<?php
// api/chat.php - Server-side Gemini AI Integration with PHP cURL
require_once __DIR__ . '/../config.php';

header('Content-Type: application/json; charset=utf-8');

if ($_SERVER['REQUEST_METHOD'] !== 'POST') {
    sendJson(405, ['error' => 'Method not allowed. Use POST.']);
}

$contentType = $_SERVER['CONTENT_TYPE'] ?? '';
if (!str_contains(strtolower($contentType), 'application/json')) {
    sendJson(415, ['error' => 'Content-Type must be application/json.']);
}

$rawInput = file_get_contents('php://input');
$body = json_decode($rawInput, true);
if (!is_array($body)) {
    sendJson(400, ['error' => 'Invalid JSON request body.']);
}

$message = trim($body['message'] ?? '');
if ($message === '') {
    sendJson(400, ['error' => 'Please enter a message.']);
}
if (strlen($message) > 2000) {
    sendJson(413, ['error' => 'Message is too long (maximum 2,000 characters).']);
}

if (empty(GEMINI_API_KEY)) {
    sendJson(503, ['error' => 'AI is not configured. Add GEMINI_API_KEY to config.php or .env.']);
}

// Clean chat history
$contents = [];
$systemInstruction = "You are the ResQx Emergency & Personal Safety Assistant. Your job is to provide clear, calm, practical, and life-saving safety guidance. When the user faces an urgent emergency (such as medical crisis, fire, severe bleeding, natural disaster, violence, or immediate danger), provide immediate action steps first. Remind them to contact local emergency services immediately (e.g. 112 in India, 911 in the US). Keep safety advice concise, actionable, and formatted cleanly.";

if (!empty($body['history']) && is_array($body['history'])) {
    foreach (array_slice($body['history'], -10) as $h) {
        if (is_array($h)) {
            $role = ($h['role'] ?? '') === 'assistant' ? 'model' : ($h['role'] ?? 'user');
            $txt = $h['text'] ?? ($h['parts'][0]['text'] ?? '');
            if ($txt !== '') {
                $contents[] = [
                    'role' => $role,
                    'parts' => [['text' => mb_substr(strval($txt), 0, 2000)]]
                ];
            }
        }
    }
}
$contents[] = [
    'role' => 'user',
    'parts' => [['text' => $message]]
];

$models = array_unique([GEMINI_MODEL, 'gemini-3.5-flash-lite', 'gemini-3.8-flash', 'gemini-2.5-flash']);
$lastReply = '';
$usedModel = '';
$lastError = '';
$lastHttpCode = 0;

foreach ($models as $m) {
    $endpoint = 'https://generativelanguage.googleapis.com/v1beta/models/' . urlencode($m) . ':generateContent';
    $payload = [
        'systemInstruction' => ['parts' => [['text' => $systemInstruction]]],
        'contents' => $contents,
        'generationConfig' => [
            'temperature' => 0.35,
            'maxOutputTokens' => 2048,
            'topP' => 0.9
        ]
    ];

    $ch = curl_init($endpoint);
    curl_setopt_array($ch, [
        CURLOPT_RETURNTRANSFER => true,
        CURLOPT_POST => true,
        CURLOPT_HTTPHEADER => [
            'Content-Type: application/json',
            'x-goog-api-key: ' . GEMINI_API_KEY
        ],
        CURLOPT_POSTFIELDS => json_encode($payload),
        CURLOPT_TIMEOUT => 25,
        CURLOPT_SSL_VERIFYPEER => false
    ]);

    $res = curl_exec($ch);
    $httpCode = curl_getinfo($ch, CURLINFO_HTTP_CODE);
    $curlErr = curl_error($ch);
    curl_close($ch);

    $lastHttpCode = $httpCode;
    if ($curlErr) {
        $lastError = "Connection error: $curlErr";
        continue;
    }

    $json = json_decode($res, true);
    if ($httpCode === 200 && !empty($json['candidates'][0]['content']['parts'])) {
        $parts = $json['candidates'][0]['content']['parts'];
        $textParts = [];
        foreach ($parts as $p) {
            if (!empty($p['text'])) $textParts[] = $p['text'];
        }
        $lastReply = trim(implode("\n", $textParts));
        if ($lastReply !== '') {
            $usedModel = $m;
            break;
        }
    } else {
        $errMsg = $json['error']['message'] ?? "HTTP $httpCode";
        $lastError = "Model $m error: $errMsg";
        if (str_contains(strtoupper($errMsg), 'API_KEY_INVALID') || str_contains(strtoupper($errMsg), 'API KEY NOT VALID')) {
            break;
        }
    }
}

if ($lastReply !== '') {
    sendJson(200, [
        'reply' => $lastReply,
        'model' => $usedModel
    ]);
} else {
    $code = ($lastHttpCode === 429 || $lastHttpCode === 503) ? 503 : 502;
    sendJson($code, [
        'error' => "The AI service could not complete the request. " . substr($lastError, 0, 240)
    ]);
}
