<?php
// api/config.php - Client-side public configurations
require_once __DIR__ . '/../config.php';

sendJson(200, [
    'googleMapsKey' => GOOGLE_MAPS_API_KEY,
    'activeModel' => GEMINI_MODEL
]);
