using System;
using System.Security.Cryptography;
using System.Text;
using api_backend.Models;
using Microsoft.AspNetCore.Identity;
using Microsoft.Extensions.Configuration;

namespace api_backend.Services
{
    /// <summary>
    /// Centralizes password hashing (with automatic legacy plaintext upgrade) and JWT key resolution.
    /// </summary>
    public static class SecurityHelper
    {
        public const string DevFallbackJwtKey = "SuperSecretKeyForTransportManagementSystem!123";
        private static readonly PasswordHasher<User> PasswordHasher = new();

        public static string GetJwtSigningKey(IConfiguration configuration, bool requireStrongInProduction = false)
        {
            var key = Environment.GetEnvironmentVariable("JWT_KEY")
                ?? configuration["Jwt:Key"];

            if (string.IsNullOrWhiteSpace(key))
            {
                key = DevFallbackJwtKey;
            }

            if (requireStrongInProduction &&
                (key == DevFallbackJwtKey || key.Length < 32))
            {
                throw new InvalidOperationException(
                    "JWT_KEY environment variable must be configured with a strong secret (32+ characters) when running in Production.");
            }

            return key;
        }

        public static string HashPassword(User user, string plainPassword)
        {
            return PasswordHasher.HashPassword(user, plainPassword);
        }

        public static bool VerifyPassword(User user, string providedPassword, out bool needsUpgrade)
        {
            needsUpgrade = false;
            if (string.IsNullOrEmpty(user.PasswordHash) || string.IsNullOrEmpty(providedPassword))
            {
                return false;
            }

            // ASP.NET Core Identity v3 PBKDF2 hashes always start with "AQAAAA"
            if (user.PasswordHash.StartsWith("AQAAAA", StringComparison.Ordinal))
            {
                var result = PasswordHasher.VerifyHashedPassword(user, user.PasswordHash, providedPassword);
                if (result == PasswordVerificationResult.SuccessRehashNeeded)
                {
                    needsUpgrade = true;
                    return true;
                }
                return result == PasswordVerificationResult.Success;
            }

            // Legacy plaintext row in DB: constant-time compare, then caller upgrades to PBKDF2 hash
            var storedBytes = Encoding.UTF8.GetBytes(user.PasswordHash);
            var providedBytes = Encoding.UTF8.GetBytes(providedPassword);
            bool matches = storedBytes.Length == providedBytes.Length
                && CryptographicOperations.FixedTimeEquals(storedBytes, providedBytes);

            if (matches)
            {
                needsUpgrade = true;
            }
            return matches;
        }
    }
}
