/* ═══════════════════════════════════════════════════════════════
   MediVault — QR Code Generation & Scanning
   Uses qrcode.js for generation and html5-qrcode for camera scanning
   ═══════════════════════════════════════════════════════════════ */

const QR = {
    scanner: null,

    // ─── Generate QR Code (client-side using library) ──────────
    // Generates at 2x resolution then CSS-scales down for crisper modules
    async generateToElement(elementId, data, displaySize = 360) {
        const container = document.getElementById(elementId);
        if (!container) return;

        container.innerHTML = '';

        // Validate data length before attempting generation
        if (data.length > 4296) {
            container.innerHTML = '<p style="color: var(--danger); text-align: center;">Data too large for QR code. Please reduce content.</p>';
            return;
        }

        // Use QRCode library (loaded from CDN)
        if (typeof QRCode !== 'undefined') {
            // Use lower error correction for dense payloads to keep QR version manageable
            const correctionLevel = data.length > 1500
                ? QRCode.CorrectLevel.L
                : QRCode.CorrectLevel.M;

            // Render at 2x resolution for sharper modules, will scale via CSS
            const renderSize = Math.max(displaySize * 2, 800);

            new QRCode(container, {
                text: data,
                width: renderSize,
                height: renderSize,
                // MUST use pure black — #0a0e27 causes ZXing binarizer failures
                colorDark: '#000000',
                colorLight: '#ffffff',
                correctLevel: correctionLevel
            });

            // Scale the canvas/image down to display size via CSS
            const canvas = container.querySelector('canvas');
            if (canvas) {
                canvas.style.width = displaySize + 'px';
                canvas.style.height = displaySize + 'px';
                canvas.style.maxWidth = '100%';
                canvas.style.imageRendering = 'pixelated';
            }
            const img = container.querySelector('img');
            if (img) {
                img.style.width = displaySize + 'px';
                img.style.height = displaySize + 'px';
                img.style.maxWidth = '100%';
                img.style.imageRendering = 'pixelated';
            }
        } else {
            container.innerHTML = '<p style="color: var(--danger);">QR library not loaded</p>';
        }
    },

    // ─── Generate QR via server (returns base64 image) ─────────
    async generateViaServer(encryptedPayload, dataSize) {
        const data = await App.api('/api/generate-qr', {
            method: 'POST',
            body: JSON.stringify({
                encrypted_payload: encryptedPayload,
                data_size: dataSize || encryptedPayload.length
            })
        });
        return data.qr_image;
    },

    // ─── Start QR Scanner ──────────────────────────────────────
    async startScanner(elementId, onSuccess) {
        if (typeof Html5Qrcode === 'undefined') {
            Toast.show('QR scanner library not loaded', 'error');
            return;
        }

        try {
            this.scanner = new Html5Qrcode(elementId);

            await this.scanner.start(
                { facingMode: 'environment' },
                {
                    fps: 15,
                    qrbox: { width: 300, height: 300 },
                    aspectRatio: 1.0,
                    experimentalFeatures: {
                        useBarCodeDetectorIfSupported: true
                    }
                },
                (decodedText) => {
                    this.stopScanner();
                    onSuccess(decodedText);
                },
                (errorMessage) => {
                    // Scan error — ignore, keep scanning
                }
            );
        } catch (err) {
            console.error('Scanner error:', err);
            const container = document.getElementById(elementId);
            let msg = 'Camera access denied or not available.';
            
            if (err.name === 'NotAllowedError' || err === 'NotAllowedError' ||
                (typeof err === 'string' && err.includes('NotAllowedError'))) {
                msg = 'Camera permission denied. Please allow camera access or use the upload option below.';
                if (container) {
                    container.innerHTML = `
                        <div style="padding: 40px 20px; text-align: center; background: rgba(0,0,0,0.05); border-radius: 12px; border: 2px dashed var(--border);">
                            <div style="font-size: 2.5rem; margin-bottom: 12px;">📷🚫</div>
                            <h4 style="margin-bottom: 8px;">Camera Blocked</h4>
                            <p style="font-size: 0.9rem; color: var(--text-secondary); margin-bottom: 20px;">
                                Browser denied camera access. You can still scan by uploading an image.
                            </p>
                            <button class="btn btn-primary btn-sm" onclick="document.getElementById('qr-file-input').click()">
                                📁 Select QR Image
                            </button>
                        </div>
                    `;
                }
            } else if (err.name === 'NotFoundError' || (typeof err === 'string' && err.includes('NotFoundError'))) {
                msg = 'No camera found on this device. Please upload a QR image instead.';
                if (container) {
                    container.innerHTML = `
                        <div style="padding: 40px 20px; text-align: center; background: rgba(0,0,0,0.05); border-radius: 12px; border: 2px dashed var(--border);">
                            <div style="font-size: 2.5rem; margin-bottom: 12px;">📷❌</div>
                            <h4 style="margin-bottom: 8px;">No Camera Found</h4>
                            <p style="font-size: 0.9rem; color: var(--text-secondary); margin-bottom: 20px;">
                                No camera detected. Upload a QR code image instead.
                            </p>
                            <button class="btn btn-primary btn-sm" onclick="document.getElementById('qr-file-input').click()">
                                📁 Select QR Image
                            </button>
                        </div>
                    `;
                }
            }
            Toast.show(msg, 'warning');
        }
    },

    // ─── Stop QR Scanner ───────────────────────────────────────
    async stopScanner() {
        if (this.scanner) {
            try {
                const state = this.scanner.getState();
                if (state === 2) {
                    await this.scanner.stop();
                }
                this.scanner.clear();
            } catch (e) {
                // Scanner may already be stopped
            }
            this.scanner = null;
        }
    },

    // ─── Scan Image File ───────────────────────────────────────
    // Uses html5-qrcode as primary, falls back to canvas-based decoding
    async scanFile(file) {
        // Primary: try html5-qrcode's built-in file scanner
        if (typeof Html5Qrcode !== 'undefined') {
            try {
                const result = await this._scanWithHtml5Qrcode(file);
                return result;
            } catch (err) {
                console.warn('html5-qrcode file scan failed, trying canvas fallback:', err.message);
            }
        }

        // Fallback: decode via canvas + html5-qrcode video frame decoder
        try {
            const result = await this._scanWithCanvas(file);
            return result;
        } catch (err) {
            console.error('All scan methods failed:', err);
            throw new Error('Could not read QR code from image. Make sure the image is clear and well-lit.');
        }
    },

    // Internal: scan using html5-qrcode scanFile API
    async _scanWithHtml5Qrcode(file) {
        let scanContainer = document.getElementById('qr-file-scan-temp');
        if (!scanContainer) {
            scanContainer = document.createElement('div');
            scanContainer.id = 'qr-file-scan-temp';
            scanContainer.style.cssText = 'position:absolute;left:-9999px;width:1px;height:1px;overflow:hidden;';
            document.body.appendChild(scanContainer);
        }
        scanContainer.innerHTML = '';

        const html5QrCode = new Html5Qrcode('qr-file-scan-temp');
        try {
            const decodedText = await html5QrCode.scanFile(file, true);
            html5QrCode.clear();
            return decodedText;
        } catch (err) {
            html5QrCode.clear();
            throw err;
        }
    },

    // Internal: scan by rendering image on canvas then decoding pixel data
    async _scanWithCanvas(file) {
        return new Promise((resolve, reject) => {
            const reader = new FileReader();
            reader.onload = (e) => {
                const img = new Image();
                img.onload = () => {
                    // Render at higher resolution for better decoding
                    const maxDim = 1024;
                    let w = img.width, h = img.height;
                    if (w > maxDim || h > maxDim) {
                        const scale = maxDim / Math.max(w, h);
                        w = Math.round(w * scale);
                        h = Math.round(h * scale);
                    }

                    const canvas = document.createElement('canvas');
                    canvas.width = w;
                    canvas.height = h;
                    const ctx = canvas.getContext('2d');
                    
                    // Draw with white background first (helps with transparency)
                    ctx.fillStyle = '#ffffff';
                    ctx.fillRect(0, 0, w, h);
                    ctx.drawImage(img, 0, 0, w, h);

                    // Try to decode using html5-qrcode on the canvas data
                    canvas.toBlob(async (blob) => {
                        if (!blob) {
                            reject(new Error('Failed to process image'));
                            return;
                        }
                        const canvasFile = new File([blob], 'qr-canvas.png', { type: 'image/png' });
                        
                        try {
                            // Create a new, visible container for this attempt
                            let container2 = document.getElementById('qr-canvas-scan-temp');
                            if (!container2) {
                                container2 = document.createElement('div');
                                container2.id = 'qr-canvas-scan-temp';
                                container2.style.cssText = 'position:absolute;left:-9999px;width:1px;height:1px;overflow:hidden;';
                                document.body.appendChild(container2);
                            }
                            container2.innerHTML = '';

                            const qr2 = new Html5Qrcode('qr-canvas-scan-temp');
                            const decoded = await qr2.scanFile(canvasFile, true);
                            qr2.clear();
                            resolve(decoded);
                        } catch (e) {
                            reject(e);
                        }
                    }, 'image/png');
                };
                img.onerror = () => reject(new Error('Failed to load image'));
                img.src = e.target.result;
            };
            reader.onerror = () => reject(new Error('Failed to read file'));
            reader.readAsDataURL(file);
        });
    },

    // ─── Parse scanned QR data ─────────────────────────────────
    parseQRData(rawText) {
        try {
            const parsed = JSON.parse(rawText);
            if (parsed.type === 'medivault_record' || parsed.type === 'medivault_all_records') {
                return parsed;
            }
            if (parsed.k && parsed.d) {
                return parsed;
            }
            return null;
        } catch {
            return null;
        }
    }
};
