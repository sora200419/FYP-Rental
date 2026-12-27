// src/lib/blockchain.ts
// Server-only — never import from a 'use client' component.
// Handles broadcasting and verifying document/evidence SHA-256 hashes on Ethereum Sepolia.

import { ethers } from 'ethers';
import { withDistributedLock } from './ratelimit';

const SEPOLIA_CHAIN_ID = 11155111;
const SEPOLIA_NETWORK = ethers.Network.from(SEPOLIA_CHAIN_ID);

export type BlockchainRecordType =
  | 'AGREEMENT_TEXT'
  | 'SIGNATURE_PROOF'
  | 'CONDITION_REPORT'
  | 'DEPOSIT_SETTLEMENT'
  | 'STAMP_CERTIFICATE';

const LEGACY_PAYLOAD_RE = /^RentalEase:sha256:([a-f0-9]{64})$/i;
const V1_PAYLOAD_RE =
  /^RentalEase:v1:(AGREEMENT_TEXT|SIGNATURE_PROOF|CONDITION_REPORT|DEPOSIT_SETTLEMENT|STAMP_CERTIFICATE):sha256:([a-f0-9]{64})$/i;

function createSepoliaProvider(rpcUrl: string) {
  return new ethers.JsonRpcProvider(rpcUrl, SEPOLIA_NETWORK, {
    staticNetwork: SEPOLIA_NETWORK,
  });
}

export function isSepoliaConfigured(): boolean {
  return Boolean(process.env.SEPOLIA_RPC_URL && process.env.BLOCKCHAIN_PRIVATE_KEY);
}

export function getPlatformWalletAddress(): string | null {
  const key = process.env.BLOCKCHAIN_PRIVATE_KEY;
  if (!key) return null;
  try {
    return new ethers.Wallet(key).address;
  } catch {
    return null;
  }
}

export function buildOnChainPayload(
  contentHash: string,
  recordType: BlockchainRecordType = 'AGREEMENT_TEXT',
): { prefix: string; message: string } {
  const normalized = contentHash.trim().toLowerCase();
  if (recordType === 'AGREEMENT_TEXT') {
    const prefix = 'RentalEase:sha256:';
    return { prefix, message: `${prefix}${normalized}` };
  }
  const prefix = `RentalEase:v1:${recordType}:sha256:`;
  return { prefix, message: `${prefix}${normalized}` };
}

export function parseOnChainPayload(
  decoded: string,
): { recordType: BlockchainRecordType; hash: string } | null {
  const legacyMatch = decoded.match(LEGACY_PAYLOAD_RE);
  if (legacyMatch) {
    return {
      recordType: 'AGREEMENT_TEXT',
      hash: legacyMatch[1].toLowerCase(),
    };
  }
  const v1Match = decoded.match(V1_PAYLOAD_RE);
  if (v1Match) {
    return {
      recordType: v1Match[1].toUpperCase() as BlockchainRecordType,
      hash: v1Match[2].toLowerCase(),
    };
  }
  return null;
}

export async function anchorRecordToBlockchain(
  contentHash: string,
  recordType: BlockchainRecordType = 'AGREEMENT_TEXT',
): Promise<{ txHash: string; signerAddress: string; payloadPrefix: string }> {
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

  const { prefix, message } = buildOnChainPayload(contentHash, recordType);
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

  return {
    txHash: tx.hash,
    signerAddress: wallet.address,
    payloadPrefix: prefix,
  };
}

// Backwards-compatible wrapper returning only the txHash string.
export async function anchorHashToBlockchain(
  contentHash: string,
): Promise<string> {
  const result = await anchorRecordToBlockchain(contentHash, 'AGREEMENT_TEXT');
  return result.txHash;
}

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

    const decoded = ethers.toUtf8String(tx.data);
    return parseOnChainPayload(decoded)?.hash ?? null;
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
  onChainRecordType?: BlockchainRecordType | null;
  signerMatchesPlatform: boolean | null;
  message: string;
}

export async function verifyTransactionOnSepolia(
  txHash: string,
  expectedContentHash?: string | null,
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
      onChainRecordType: null,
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
      onChainRecordType: null,
      signerMatchesPlatform: null,
      message: 'The transaction hash is malformed.',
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
        onChainRecordType: null,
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
        onChainRecordType: null,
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
        onChainRecordType: null,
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
    let onChainRecordType: BlockchainRecordType | null = null;
    if (tx?.data && tx.data !== '0x') {
      try {
        const decoded = ethers.toUtf8String(tx.data);
        const parsed = parseOnChainPayload(decoded);
        onChainHash = parsed?.hash ?? null;
        onChainRecordType = parsed?.recordType ?? null;
      } catch {
        onChainHash = null;
        onChainRecordType = null;
      }
    }

    if (!onChainHash) {
      return {
        status: 'MISMATCH',
        txHash,
        etherscanUrl,
        blockNumber: receipt.blockNumber,
        blockTimestamp,
        onChainHash: null,
        onChainRecordType: null,
        signerMatchesPlatform,
        message: 'This transaction does not contain a valid RentalEase SHA-256 payload.',
      };
    }

    if (
      expectedContentHash &&
      onChainHash.toLowerCase() !== expectedContentHash.toLowerCase()
    ) {
      return {
        status: 'MISMATCH',
        txHash,
        etherscanUrl,
        blockNumber: receipt.blockNumber,
        blockTimestamp,
        onChainHash,
        onChainRecordType,
        signerMatchesPlatform,
        message: 'The on-chain payload hash does not match the record fingerprint.',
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
        onChainRecordType,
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
      onChainRecordType,
      signerMatchesPlatform,
      message: expectedContentHash
        ? 'Verified on Ethereum Sepolia — on-chain SHA-256 hash matches this record.'
        : 'Verified on Ethereum Sepolia — valid RentalEase SHA-256 proof found on-chain.',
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
      onChainRecordType: null,
      signerMatchesPlatform: null,
      message: 'Could not reach the Sepolia RPC endpoint right now. Please try again shortly.',
    };
  }
}

export async function verifyAgreementOnSepolia(
  txHash: string,
  expectedContentHash: string,
): Promise<SepoliaVerificationResult> {
  return verifyTransactionOnSepolia(txHash, expectedContentHash);
}
