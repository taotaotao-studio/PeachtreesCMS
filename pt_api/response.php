<?php
/**
 * PeachtreesCMS API - Unified Response Handler
 */

/**
 * Return JSON response
 * @param mixed $data Response data
 * @param int $status HTTP status code
 */
function jsonResponse(mixed $data, int $status = 200): never {
    http_response_code($status);
    header('Content-Type: application/json; charset=utf-8');
    echo json_encode($data, JSON_UNESCAPED_UNICODE);
    exit;
}

/**
 * Success response
 * @param mixed $data Data
 * @param string $message Message
 */
function success(mixed $data = null, string $message = 'Success'): never {
    jsonResponse([
        'success' => true,
        'message' => $message,
        'data' => $data
    ]);
}

/**
 * Error response
 * @param string $message Error message
 * @param int $status HTTP status code
 * @param string|null $code Optional machine-readable error code (e.g. SLUG_CONFLICT)
 * @param mixed $details Optional structured details for clients/agents
 */
function error(string $message = 'Error', int $status = 400, ?string $code = null, mixed $details = null): never {
    $payload = [
        'success' => false,
        'message' => $message,
        'data' => null
    ];
    if ($code !== null && $code !== '') {
        $payload['code'] = $code;
    }
    if ($details !== null) {
        $payload['details'] = $details;
    }
    jsonResponse($payload, $status);
}

/**
 * Unauthorized response
 * @param string $message Message
 * @param string $code Machine-readable error code
 */
function unauthorized(string $message = 'Unauthorized', string $code = 'UNAUTHORIZED'): never {
    error($message, 401, $code);
}

/**
 * Forbidden response
 * @param string $message Message
 * @param string $code Machine-readable error code
 */
function forbidden(string $message = 'Forbidden', string $code = 'FORBIDDEN'): never {
    error($message, 403, $code);
}

/**
 * Not found response
 * @param string $message Message
 * @param string $code Machine-readable error code
 */
function notFound(string $message = 'Not Found', string $code = 'NOT_FOUND'): never {
    error($message, 404, $code);
}

/**
 * Server error response
 * @param string $message Message
 * @param string $code Machine-readable error code
 */
function serverError(string $message = 'Internal Server Error', string $code = 'SERVER_ERROR'): never {
    error($message, 500, $code);
}

/**
 * Get JSON request body
 * @return array|null
 */
function getJsonInput(): ?array {
    $input = file_get_contents('php://input');
    return json_decode($input, true);
}

/**
 * Get request parameter (supports JSON body and GET/POST)
 * @param string $key Parameter name
 * @param mixed $default Default value
 * @return mixed
 */
function getParam(string $key, mixed $default = null): mixed {
    // First try JSON body
    $json = getJsonInput();
    if (isset($json[$key])) {
        return $json[$key];
    }
    // Then try GET
    if (isset($_GET[$key])) {
        return $_GET[$key];
    }
    // Finally try POST
    if (isset($_POST[$key])) {
        return $_POST[$key];
    }
    return $default;
}
