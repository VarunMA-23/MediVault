/* ═══════════════════════════════════════════════════════════════
   MediVault — Client-Side Encryption (AES-GCM via Web Crypto API)
   All medical data is encrypted/decrypted ONLY on the patient's device.
   v2: adds deflate compression before encryption to reduce QR payload size.
   ═══════════════════════════════════════════════════════════════ */

const Crypto = {
    // ─── Generate a random AES-256 key ─────────────────────────
    async generateKey() {
        return await window.crypto.subtle.generateKey(
            { name: 'AES-GCM', length: 256 },
            true, // extractable
            ['encrypt', 'decrypt']
        );
    },

    // ─── Export CryptoKey to base64 string ─────────────────────
    async exportKey(key) {
        const raw = await window.crypto.subtle.exportKey('raw', key);
        return this._arrayBufferToBase64(raw);
    },

    // ─── Import base64 string back to CryptoKey ───────────────
    async importKey(base64Key) {
        const raw = this._base64ToArrayBuffer(base64Key);
        return await window.crypto.subtle.importKey(
            'raw',
            raw,
            { name: 'AES-GCM', length: 256 },
            true,
            ['encrypt', 'decrypt']
        );
    },

    // ─── Encrypt data object ───────────────────────────────────
    async encryptData(data, key) {
        const encoder = new TextEncoder();
        const jsonStr = JSON.stringify(data);

        // Compress with pako if available (reduces payload 50-70%)
        let encoded;
        let compressed = false;
        if (typeof pako !== 'undefined') {
            try {
                encoded = pako.deflate(jsonStr);
                compressed = true;
            } catch (e) {
                console.warn('Compression failed, using raw:', e);
                encoded = encoder.encode(jsonStr);
            }
        } else {
            encoded = encoder.encode(jsonStr);
        }

        // Generate random 12-byte IV
        const iv = window.crypto.getRandomValues(new Uint8Array(12));

        const ciphertext = await window.crypto.subtle.encrypt(
            { name: 'AES-GCM', iv: iv },
            key,
            encoded
        );

        // Combine: [1-byte flags][12-byte IV][ciphertext]
        // flags byte: bit 0 = compressed
        const flagsByte = compressed ? 1 : 0;
        const combined = new Uint8Array(1 + iv.length + ciphertext.byteLength);
        combined[0] = flagsByte;
        combined.set(iv, 1);
        combined.set(new Uint8Array(ciphertext), 1 + iv.length);

        return this._arrayBufferToBase64(combined.buffer);
    },

    // ─── Decrypt data back to object ───────────────────────────
    async decryptData(encryptedBase64, key) {
        const combined = new Uint8Array(this._base64ToArrayBuffer(encryptedBase64));

        // Check for v2 format (flags byte) vs v1 format (raw IV+ciphertext)
        // v1 format: first 12 bytes are IV, rest is ciphertext
        // v2 format: first byte is flags, next 12 bytes are IV, rest is ciphertext
        // Heuristic: if combined length is what you'd expect from v1, try both
        let iv, ciphertext, compressed;

        // Try v2 format first (flags + IV + ciphertext)
        const flags = combined[0];
        if (flags === 0 || flags === 1) {
            // Could be v2 — try it
            compressed = (flags & 1) === 1;
            iv = combined.slice(1, 13);
            ciphertext = combined.slice(13);

            try {
                const decrypted = await window.crypto.subtle.decrypt(
                    { name: 'AES-GCM', iv: iv },
                    key,
                    ciphertext
                );

                if (compressed && typeof pako !== 'undefined') {
                    const decompressed = pako.inflate(new Uint8Array(decrypted), { to: 'string' });
                    return JSON.parse(decompressed);
                } else {
                    const decoder = new TextDecoder();
                    const jsonStr = decoder.decode(decrypted);
                    return JSON.parse(jsonStr);
                }
            } catch (e) {
                // v2 failed — fall through to v1
            }
        }

        // Fallback: v1 format (no flags byte, just IV + ciphertext)
        iv = combined.slice(0, 12);
        ciphertext = combined.slice(12);

        const decrypted = await window.crypto.subtle.decrypt(
            { name: 'AES-GCM', iv: iv },
            key,
            ciphertext
        );

        const decoder = new TextDecoder();
        const jsonStr = decoder.decode(decrypted);
        return JSON.parse(jsonStr);
    },

    // ─── Pack record + key for QR transfer ─────────────────────
    async packForQR(data) {
        const key = await this.generateKey();
        const encrypted = await this.encryptData(data, key);
        const exportedKey = await this.exportKey(key);

        return JSON.stringify({
            k: exportedKey,
            d: encrypted
        });
    },

    // ─── Unpack QR data back to record ─────────────────────────
    async unpackFromQR(qrString) {
        const parsed = JSON.parse(qrString);

        // Handle MediVault envelope format — single record
        if (parsed.type === 'medivault_record' && parsed.payload) {
            const inner = JSON.parse(parsed.payload);
            const record = await this._decryptWithKey(inner.d, inner.k);
            record.doctor_id = record.doctor_id || parsed.doctor_id;
            record.doctor_name = record.doctor_name || parsed.doctor_name;
            return record;
        }

        // Handle MediVault envelope format — all records bundle
        if (parsed.type === 'medivault_all_records' && parsed.payload) {
            const inner = JSON.parse(parsed.payload);
            const data = await this._decryptWithKey(inner.d, inner.k);
            return data;
        }

        // Fallback — raw encrypted payload (k + d at top level)
        if (parsed.k && parsed.d) {
            return await this._decryptWithKey(parsed.d, parsed.k);
        }

        throw new Error('Unrecognized QR data format');
    },

    async _decryptWithKey(encData, keyB64) {
        const key = await this.importKey(keyB64);
        return await this.decryptData(encData, key);
    },

    // ─── Utility: ArrayBuffer <-> Base64 ───────────────────────
    _arrayBufferToBase64(buffer) {
        const bytes = new Uint8Array(buffer);
        let binary = '';
        for (let i = 0; i < bytes.byteLength; i++) {
            binary += String.fromCharCode(bytes[i]);
        }
        return btoa(binary);
    },

    _base64ToArrayBuffer(base64) {
        const binary = atob(base64);
        const bytes = new Uint8Array(binary.length);
        for (let i = 0; i < binary.length; i++) {
            bytes[i] = binary.charCodeAt(i);
        }
        return bytes.buffer;
    }
};
