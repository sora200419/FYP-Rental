// src/lib/blockchain.ts
// Server-only — never import from a 'use client' component.
// Handles broadcasting document hashes to the Ethereum Sepolia testnet.

import { ethers } from 'ethers';
import { withDistributedLock } from './ratelimit';

const SEPOLIA_CHAIN_ID = 11155111;
const SEPOLIA_NETWORK = ethers.Network.from(SEPOLIA_CHAIN_ID);

function createSepoliaProvider(rpcUrl: string) {
  return new ethers.JsonRpcProvider(rpcUrl, SEPOLIA_NETWORK, {
    staticNetwork: SEPOLIA_NETWORK,
  });
}

// ── anchorHashToBlockchain ──────────────────────────────────────────────────
//
// Takes the SHA-256 hex string of a signed agreement and embeds it as the
// data payload of a zero-value Ethereum transaction on the Sepolia testnet.
//
// Why this works as proof:
//   - Every Ethereum transaction is permanently stored on thousands of nodes
//     worldwide. No single party — including us — can delete or modify it.
//   - The transaction's data field contains our document hash. Anyone can
//     decode it and verify it matches the stored rawContent.
//   - The transaction timestamp is set by the network, not by us, so it
//     cannot be backdated.
//
// Returns the transaction hash (txHash), which is the 66-character hex string
// that can be looked up at https://sepolia.etherscan.io/tx/{txHash}.
//
// Throws if the broadcast fails — the caller should handle this gracefully
// and not block the signing flow on a blockchain failure.

export async function anchorHashToBlockchain(
  contentHash: string,
): Promise<string> {
  if (!process.env.BLOCKCHAIN_PRIVATE_KEY) {
    throw new Error(
      'BLOCKCHAIN_PRIVATE_KEY is not set in environment variables',
    );
  }
  if (!process.env.SEPOLIA_RPC_URL) {
    throw new Error('SEPOLIA_RPC_URL is not set in environment variables');
  }

  // JsonRpcProvider pinned statically to Sepolia (chain ID 11155111) so a
  // misconfigured RPC URL cannot silently broadcast to Ethereum mainnet.
  const provider = createSepoliaProvider(process.env.SEPOLIA_RPC_URL);

  // Dedicated anchoring wallet — never the same key as any user wallet.
  const wallet = new ethers.Wallet(
    process.env.BLOCKCHAIN_PRIVATE_KEY,
    provider,
  );

  // Self-describing UTF-8 payload: "RentalEase:sha256:<64-char-hex-hash>"
  const message = `RentalEase:sha256:${contentHash}`;
  const data = ethers.hexlify(ethers.toUtf8Bytes(message));

  // Serialise concurrent signings sharing the same wallet to prevent nonce collisions.
  const tx = await withDistributedLock(
    'lock:blockchain:sepolia-nonce',
    30_000,
    () =>
      wallet.sendTransaction({
        to: wallet.address,
        value: BigInt(0),
        data,
      }),
  );

  // Return tx.hash right after broadcast so signing does not wait ~12s for mining.
  return tx.hash;
}

// ── verifyHashOnChain (utility for FYP demonstration & verification) ─────────
//
// Fetches the transaction and receipt from Sepolia, requires confirmed success
// (receipt.status === 1), optionally verifies the sender matches our anchoring
// wallet, and decodes the embedded document hash.
export async function verifyHashOnChain(
  txHash: string,
): Promise<string | null> {
  if (!process.env.SEPOLIA_RPC_URL) return null;

  try {
    const provider = createSepoliaProvider(process.env.SEPOLIA_RPC_URL);
    const [tx, receipt] = await Promise.all([
      provider.getTransaction(txHash),
      provider.getTransactionReceipt(txHash),
    ]);

    if (!tx || !tx.data || tx.data === '0x') return null;
    if (!receipt || receipt.status !== 1 || receipt.blockNumber == null) return null;

    if (process.env.BLOCKCHAIN_PRIVATE_KEY) {
      const expectedFrom = new ethers.Wallet(
        process.env.BLOCKCHAIN_PRIVATE_KEY,
      ).address.toLowerCase();
      if (tx.from.toLowerCase() !== expectedFrom) return null;
    }

    // Decode the hex data field back to a UTF-8 string
    const decoded = ethers.toUtf8String(tx.data);

    // Check it matches our format and extract the hash
    const match = decoded.match(/^RentalEase:sha256:([a-f0-9]{64})$/);
    return match ? match[1] : null;
  } catch {
    return null;
  }
}

export type SepoliaVerificationStatus =
  | 'VERIFIED'
  | 'MISMATCH'
  | 'PENDING'
  | 'NOT_FOUND'
  | 'UNCONFIGURED'
  | 'ERROR';

export interface SepoliaVerificationResult {
  status: SepoliaVerificationStatus;
  txHash: string;
  etherscanUrl: string;
  blockNumber: number | null;
  blockTimestamp: string | null;
  onChainHash: string | null;
  signerMatchesPlatform: boolean | null;
  message: string;
}

export async function verifyAgreementOnSepolia(
  txHash: string,
  expectedContentHash: string,
): Promise<SepoliaVerificationResult> {
  const etherscanUrl = `https://sepolia.etherscan.io/tx/${encodeURIComponent(txHash)}`;

  if (!process.env.SEPOLIA_RPC_URL) {
    return {
      status: 'UNCONFIGURED',
      txHash,
      etherscanUrl,
      blockNumber: null,
      blockTimestamp: null,
      onChainHash: null,
      signerMatchesPlatform: null,
      message: 'Sepolia RPC is not configured on this server. You can verify directly on Etherscan.',
    };
  }

  if (!/^0x[a-fA-F0-9]{64}$/.test(txHash)) {
    return {
      status: 'NOT_FOUND',
      txHash,
      etherscanUrl,
      blockNumber: null,
      blockTimestamp: null,
      onChainHash: null,
      signerMatchesPlatform: null,
      message: 'The stored transaction hash is malformed.',
    };
  }

  try {
    const provider = createSepoliaProvider(process.env.SEPOLIA_RPC_URL);
    const [tx, receipt] = await Promise.all([
      provider.getTransaction(txHash),
      provider.getTransactionReceipt(txHash),
    ]);

    if (!tx && !receipt) {
      return {
        status: 'NOT_FOUND',
        txHash,
        etherscanUrl,
        blockNumber: null,
        blockTimestamp: null,
        onChainHash: null,
        signerMatchesPlatform: null,
        message: 'Transaction was not found on Ethereum Sepolia.',
      };
    }

    if (!receipt || receipt.blockNumber == null) {
      return {
        status: 'PENDING',
        txHash,
        etherscanUrl,
        blockNumber: null,
        blockTimestamp: null,
        onChainHash: null,
        signerMatchesPlatform: null,
        message: 'Transaction is broadcast and waiting to be mined on Sepolia.',
      };
    }

    if (receipt.status !== 1) {
      return {
        status: 'ERROR',
        txHash,
        etherscanUrl,
        blockNumber: receipt.blockNumber,
        blockTimestamp: null,
        onChainHash: null,
        signerMatchesPlatform: null,
        message: 'The on-chain transaction reverted or failed.',
      };
    }

    let blockTimestamp: string | null = null;
    try {
      const block = await provider.getBlock(receipt.blockNumber);
      if (block?.timestamp) {
        blockTimestamp = new Date(Number(block.timestamp) * 1000).toISOString();
      }
    } catch {
      blockTimestamp = null;
    }

    let signerMatchesPlatform: boolean | null = null;
    if (process.env.BLOCKCHAIN_PRIVATE_KEY && tx?.from) {
      try {
        const expectedFrom = new ethers.Wallet(
          process.env.BLOCKCHAIN_PRIVATE_KEY,
        ).address.toLowerCase();
        signerMatchesPlatform = tx.from.toLowerCase() === expectedFrom;
      } catch {
        signerMatchesPlatform = null;
      }
    }

    let onChainHash: string | null = null;
    if (tx?.data && tx.data !== '0x') {
      try {
        const decoded = ethers.toUtf8String(tx.data);
        const match = decoded.match(/^RentalEase:sha256:([a-f0-9]{64})$/);
        onChainHash = match ? match[1] : null;
      } catch {
        onChainHash = null;
      }
    }

    const expectedLower = expectedContentHash.toLowerCase();
    if (!onChainHash || onChainHash.toLowerCase() !== expectedLower) {
      return {
        status: 'MISMATCH',
        txHash,
        etherscanUrl,
        blockNumber: receipt.blockNumber,
        blockTimestamp,
        onChainHash,
        signerMatchesPlatform,
        message: 'The on-chain payload hash does not match the agreement fingerprint.',
      };
    }

    if (signerMatchesPlatform === false) {
      return {
        status: 'MISMATCH',
        txHash,
        etherscanUrl,
        blockNumber: receipt.blockNumber,
        blockTimestamp,
        onChainHash,
        signerMatchesPlatform,
        message: 'The transaction matches the hash, but its sender does not match the platform anchoring wallet.',
      };
    }

    return {
      status: 'VERIFIED',
      txHash,
      etherscanUrl,
      blockNumber: receipt.blockNumber,
      blockTimestamp,
      onChainHash,
      signerMatchesPlatform,
      message: 'Verified on Ethereum Sepolia — on-chain SHA-256 hash matches this agreement.',
    };
  } catch (error) {
    console.error('Sepolia verification error:', error);
    return {
      status: 'ERROR',
      txHash,
      etherscanUrl,
      blockNumber: null,
      blockTimestamp: null,
      onChainHash: null,
      signerMatchesPlatform: null,
      message: 'Could not reach the Sepolia RPC endpoint right now. Please try again shortly.',
    };
  }
}
