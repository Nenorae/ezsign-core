// SPDX-License-Identifier: MIT
pragma solidity 0.8.24;

/// @title INonceRegistry
/// @notice Interface untuk registri nonce anti-replay dengan domain separation
interface INonceRegistry {
    // ═══════════════════════════════════════════════════════════════
    //                          ERRORS
    // ═══════════════════════════════════════════════════════════════
    error NR_NonceAlreadyUsed(bytes32 userHash, uint8 domain, uint256 nonce);
    error NR_Unauthorized();
    error NR_ZeroHash();
    error NR_Paused();

    // ═══════════════════════════════════════════════════════════════
    //                          EVENTS
    // ═══════════════════════════════════════════════════════════════
    event NonceConsumed(bytes32 indexed userHash, uint8 indexed domain, uint256 nonce);

    // ═══════════════════════════════════════════════════════════════
    //                        ENUMS
    // ═══════════════════════════════════════════════════════════════
    /// @notice Domain separation untuk nonce: VERIFICATION vs REVOCATION
    /// Mencegah replay lintas operasi yang berbeda
    enum NonceDomain {
        VERIFICATION,   // 0
        REVOCATION      // 1
    }

    // ═══════════════════════════════════════════════════════════════
    //                       VIEW FUNCTIONS
    // ═══════════════════════════════════════════════════════════════
    function isNonceUsed(bytes32 userHash, uint8 domain, uint256 nonce) external view returns (bool);

    // ═══════════════════════════════════════════════════════════════
    //                     MUTATIVE FUNCTIONS
    // ═══════════════════════════════════════════════════════════════
    function consumeNonce(bytes32 userHash, uint8 domain, uint256 nonce) external;
}
