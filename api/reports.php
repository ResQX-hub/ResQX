<?php
// api/reports.php - RESTful API for Emergency SOS & Incident Reports in MySQL
require_once __DIR__ . '/../config.php';

header('Content-Type: application/json; charset=utf-8');

$db = getDbConnection();
$method = $_SERVER['REQUEST_METHOD'];

// GET /api/reports.php - Retrieve latest reports
if ($method === 'GET') {
    if (!$db) {
        // Fallback demo reports if DB is not reachable
        sendJson(200, ['reports' => [], 'database' => false]);
    }

    $limit = min(50, max(1, (int)($_GET['limit'] ?? 20)));
    $sql = "SELECT id, user_name, user_phone, type, target_role, description, lat, lng, address, status, created_at 
            FROM reports 
            ORDER BY id DESC 
            LIMIT ?";
    
    $stmt = $db->prepare($sql);
    if (!$stmt) {
        sendJson(500, ['error' => 'Database error: ' . $db->error]);
    }
    $stmt->bind_param('i', $limit);
    $stmt->execute();
    $result = $stmt->get_result();

    $reports = [];
    while ($row = $result->fetch_assoc()) {
        $reports[] = [
            'id' => (int)$row['id'],
            'userName' => $row['user_name'],
            'userPhone' => $row['user_phone'],
            'type' => $row['type'],
            'targetRole' => $row['target_role'],
            'desc' => $row['description'],
            'lat' => $row['lat'] !== null ? (float)$row['lat'] : null,
            'lng' => $row['lng'] !== null ? (float)$row['lng'] : null,
            'address' => $row['address'],
            'status' => $row['status'],
            'time' => date('d M Y, h:i A', strtotime($row['created_at']))
        ];
    }
    $stmt->close();

    sendJson(200, ['reports' => $reports, 'database' => true]);
}

// POST /api/reports.php - Submit new SOS or incident report
if ($method === 'POST') {
    $rawInput = file_get_contents('php://input');
    $body = json_decode($rawInput, true);
    if (!is_array($body)) {
        sendJson(400, ['error' => 'Invalid JSON input.']);
    }

    $type = trim($body['type'] ?? 'General Emergency');
    $desc = trim($body['desc'] ?? ($body['description'] ?? ''));
    $userName = trim($body['userName'] ?? 'Anonymous Citizen');
    $userPhone = trim($body['userPhone'] ?? '');
    $lat = isset($body['lat']) && is_numeric($body['lat']) ? (float)$body['lat'] : null;
    $lng = isset($body['lng']) && is_numeric($body['lng']) ? (float)$body['lng'] : null;
    $targetRole = 'all';

    // Auto-map type to target agency
    $typeLower = strtolower($type);
    if (str_contains($typeLower, 'medical') || str_contains($typeLower, 'ambulance') || str_contains($typeLower, 'health')) {
        $targetRole = 'medical';
    } elseif (str_contains($typeLower, 'fire') || str_contains($typeLower, 'gas') || str_contains($typeLower, 'explosion')) {
        $targetRole = 'fire';
    } elseif (str_contains($typeLower, 'police') || str_contains($typeLower, 'theft') || str_contains($typeLower, 'assault') || str_contains($typeLower, 'women')) {
        $targetRole = 'police';
    } elseif (str_contains($typeLower, 'flood') || str_contains($typeLower, 'earthquake') || str_contains($typeLower, 'cyclone') || str_contains($typeLower, 'disaster')) {
        $targetRole = 'disaster';
    }

    if ($desc === '') {
        $desc = "Emergency $type alert submitted via ResQx Safety Portal.";
    }

    if (!$db) {
        sendJson(200, [
            'success' => true,
            'id' => rand(100, 999),
            'type' => $type,
            'desc' => $desc,
            'time' => date('d M Y, h:i A'),
            'database' => false,
            'notice' => 'Recorded in browser session (MySQL database offline).'
        ]);
    }

    $sql = "INSERT INTO reports (user_name, user_phone, type, target_role, description, lat, lng, status) 
            VALUES (?, ?, ?, ?, ?, ?, ?, 'pending')";
    
    $stmt = $db->prepare($sql);
    if (!$stmt) {
        sendJson(500, ['error' => 'Failed to prepare query: ' . $db->error]);
    }

    $stmt->bind_param('sssssdd', $userName, $userPhone, $type, $targetRole, $desc, $lat, $lng);
    $ok = $stmt->execute();
    $insertId = $stmt->insert_id;
    $stmt->close();

    if ($ok) {
        sendJson(201, [
            'success' => true,
            'id' => $insertId,
            'type' => $type,
            'targetRole' => $targetRole,
            'desc' => $desc,
            'lat' => $lat,
            'lng' => $lng,
            'status' => 'pending',
            'time' => date('d M Y, h:i A'),
            'database' => true
        ]);
    } else {
        sendJson(500, ['error' => 'Could not save report to database.']);
    }
}

sendJson(405, ['error' => 'Method not allowed.']);
