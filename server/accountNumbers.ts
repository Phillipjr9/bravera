import { createCipheriv, createDecipheriv, randomBytes, randomInt } from "node:crypto";

export type EncryptedAccountNumber = {
  accountNumberCiphertext: string;
  accountNumberIv: string;
  accountNumberAuthTag: string;
};

type EncryptedAccountNumberInput = Partial<EncryptedAccountNumber>;

function getEncryptionKey() {
  const value = process.env.ACCOUNT_NUMBER_ENCRYPTION_KEY?.trim() || "";
  if (!/^[a-f\d]{64}$/i.test(value)) return null;
  return Buffer.from(value, "hex");
}

/** Creates a simulator account number. The full value is only persisted encrypted. */
export function generateAccountNumber() {
  return randomInt(100_000_000_000, 1_000_000_000_000).toString();
}

export function encryptAccountNumber(accountNumber: string): EncryptedAccountNumber | null {
  const key = getEncryptionKey();
  if (!key || !/^\d{4,17}$/.test(accountNumber)) return null;
  const iv = randomBytes(12);
  const cipher = createCipheriv("aes-256-gcm", key, iv);
  const ciphertext = Buffer.concat([cipher.update(accountNumber, "utf8"), cipher.final()]);
  return {
    accountNumberCiphertext: ciphertext.toString("base64"),
    accountNumberIv: iv.toString("base64"),
    accountNumberAuthTag: cipher.getAuthTag().toString("base64"),
  };
}

/** Returns undefined unless the ciphertext can be authenticated and decrypted. */
export function decryptAccountNumber(encrypted: EncryptedAccountNumberInput): string | undefined {
  const key = getEncryptionKey();
  if (!key || !encrypted.accountNumberCiphertext || !encrypted.accountNumberIv || !encrypted.accountNumberAuthTag) return undefined;
  try {
    const iv = Buffer.from(encrypted.accountNumberIv, "base64");
    const authTag = Buffer.from(encrypted.accountNumberAuthTag, "base64");
    const ciphertext = Buffer.from(encrypted.accountNumberCiphertext, "base64");
    if (iv.length !== 12 || authTag.length !== 16 || ciphertext.length === 0) return undefined;
    const decipher = createDecipheriv("aes-256-gcm", key, iv);
    decipher.setAuthTag(authTag);
    const plaintext = Buffer.concat([decipher.update(ciphertext), decipher.final()]).toString("utf8");
    return /^\d{4,17}$/.test(plaintext) ? plaintext : undefined;
  } catch {
    return undefined;
  }
}
