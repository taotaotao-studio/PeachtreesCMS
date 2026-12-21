<?php
/**
 * PeachtreesCMS API - Password Utilities
 * Unified password hashing, verification, and minimum length constant.
 */

if (!defined('PT_MIN_PASSWORD_LENGTH')) {
    define('PT_MIN_PASSWORD_LENGTH', 8);
}

/**
 * Generate password hash
 * @param string $password
 * @return string
 */
function hashPassword(string $password): string {
    return password_hash($password, PASSWORD_DEFAULT);
}

/**
 * Verify password
 * @param string $password Plain text password
 * @param string $storedHash Hash stored in database
 * @return bool
 */
function verifyPassword(string $password, string $storedHash): bool {
    return password_verify($password, $storedHash);
}
