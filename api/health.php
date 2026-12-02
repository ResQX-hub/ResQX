<?php
// api/health.php - Health check and system verification
require_once __DIR__ . '/../config.php';

header('Content-Type: application/json; charset=utf-8');

$db = getDbConnection();
$dbOk = ($db !== null && @$db->ping());

$apiKeyConfigured = !empty(GEMINI_API_KEY);
$isCheck = isset($_GET['check']) && $_GET['check'] === '1';

if ($isCheck && $apiKeyConfigured) {
    // Perform a live ping to Gemini API
    $endpoint = 'https://generativelanguage.googleapis.com/v1beta/models/' . urlencode(GEMINI_MODEL) . ':generateContent';
    $payload = [
        'contents' => [
            ['role' => 'user', 'parts' => [['text' => 'Reply with OK only.']]]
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
        CURLOPT_TIMEOUT => 15,
        CURLOPT_SSL_VERIFYPEER => false // For local XAMPP environments
    ]);

    $raw = curl_exec($ch);
    $httpCode = curl_getinfo($ch, CURLINFO_HTTP_CODE);
    $err = curl_error($ch);
    curl_close($ch);

    $aiOk = ($httpCode === 200);
    $resData = json_decode($raw, true);

    sendJson(200, [
        'ok' => $aiOk,
        'model' => GEMINI_MODEL,
        'status' => $httpCode,
        'db' => $dbOk,
        'detail' => $aiOk ? 'Gemini replied normally.' : ($err ?: ($resData['error']['message'] ?? 'Gemini call failed'))
    ]);
}

sendJson(200, [
    'status' => 'ok',
    'configured' => $apiKeyConfigured,
    'model' => GEMINI_MODEL,
    'database' => $dbOk,
    'maps' => !empty(GOOGLE_MAPS_API_KEY)
]);
