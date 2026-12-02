// SPDX-License-Identifier: MIT
pragma solidity ^0.8.24;

import {EIP712} from "@openzeppelin/contracts/utils/cryptography/EIP712.sol";
import {ECDSA} from "@openzeppelin/contracts/utils/cryptography/ECDSA.sol";
import {Ownable} from "@openzeppelin/contracts/access/Ownable.sol";

/// Binds an X handle to a wallet after the verifier attests a public ADPACT-<hex> challenge tweet.
/// DealEscrow gates apply and claim on `linked`. One wallet, one handle, and vice versa.
contract HandleRegistry is EIP712, Ownable {
    bytes32 public constant HANDLE_TYPEHASH =
        keccak256("HandleAttestation(address wallet,string handle,uint64 postId,uint64 checkedAt)");

    address public verifier;
    mapping(address => bytes32) public handleHashOf;
    mapping(bytes32 => address) public walletOfHandle;

    event HandleLinked(address indexed wallet, string handle, uint64 postId);
    event VerifierChanged(address verifier);

    error BadHandle();
    error BadSignature();
    error BadTerms();
    error TooEarly();
    error TooLate();
    error SlotTaken();
    error NotLinked();

    constructor(address verifier_) EIP712("AdPact", "1") Ownable(msg.sender) {
        if (verifier_ == address(0)) revert BadTerms();
        verifier = verifier_;
    }

    function setVerifier(address verifier_) external onlyOwner {
        if (verifier_ == address(0)) revert BadTerms();
        verifier = verifier_;
        emit VerifierChanged(verifier_);
    }

    function hashHandle(address wallet, string calldata handle, uint64 postId, uint64 checkedAt) public view returns (bytes32) {
        return _hashTypedDataV4(keccak256(abi.encode(HANDLE_TYPEHASH, wallet, keccak256(bytes(handle)), postId, checkedAt)));
    }

    function domainSeparator() external view returns (bytes32) {
        return _domainSeparatorV4();
    }

    function linked(address wallet, string calldata handle) external view returns (bool) {
        return walletOfHandle[keccak256(bytes(handle))] == wallet;
    }

    function ownerOfHandle(string calldata handle) external view returns (address) {
        return walletOfHandle[keccak256(bytes(handle))];
    }

    /// Deterministic challenge the wallet must post from `handle`: ADPACT- plus 8 hex chars.
    function handleChallenge(address wallet, string calldata handle) public view returns (string memory) {
        bytes32 d = keccak256(abi.encode(wallet, keccak256(bytes(handle)), address(this), block.chainid));
        bytes memory out = new bytes(8);
        bytes16 lut = "0123456789ABCDEF";
        uint32 v = uint32(uint256(d) >> 224);
        for (uint256 i; i < 8; i++) out[i] = lut[uint8((v >> ((7 - i) * 4)) & 0xf)];
        return string.concat("ADPACT-", string(out));
    }

    /// Bind `handle` to the sender. Replaces a previous handle on this wallet.
    function linkHandle(string calldata handle, uint64 postId, uint64 checkedAt, bytes calldata sig) external {
        _checkHandle(handle);
        if (postId == 0) revert BadTerms();
        if (checkedAt > block.timestamp + 10 minutes) revert TooEarly();
        if (block.timestamp > uint256(checkedAt) + 1 days) revert TooLate();
        (address signer, ECDSA.RecoverError err,) = ECDSA.tryRecover(hashHandle(msg.sender, handle, postId, checkedAt), sig);
        if (err != ECDSA.RecoverError.NoError || signer != verifier) revert BadSignature();
        bytes32 h = keccak256(bytes(handle));
        address taken = walletOfHandle[h];
        if (taken != address(0) && taken != msg.sender) revert SlotTaken();
        bytes32 prev = handleHashOf[msg.sender];
        if (prev != 0 && prev != h) delete walletOfHandle[prev];
        handleHashOf[msg.sender] = h;
        walletOfHandle[h] = msg.sender;
        emit HandleLinked(msg.sender, handle, postId);
    }

    /// Drop the binding so the handle can be claimed by another wallet.
    function unlinkHandle() external {
        bytes32 prev = handleHashOf[msg.sender];
        if (prev == 0) revert NotLinked();
        delete walletOfHandle[prev];
        delete handleHashOf[msg.sender];
    }

    function _checkHandle(string memory h) internal pure {
        bytes memory b = bytes(h);
        if (b.length == 0 || b.length > 15) revert BadHandle();
        for (uint256 i; i < b.length; i++) {
            bytes1 c = b[i];
            if (!((c >= 0x61 && c <= 0x7a) || (c >= 0x30 && c <= 0x39) || c == 0x5f)) revert BadHandle();
        }
    }
}
