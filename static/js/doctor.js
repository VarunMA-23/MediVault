/* MediVault Doctor Dashboard Logic */

onReady(() => {
    if (!document.getElementById('doctor-dashboard')) return;
    if (!App.requireAuth('doctor')) return;
    App.initNavbar();

    const form = document.getElementById('medical-record-form');
    const checkupForm = document.getElementById('medical-checkup-form');
    const medsContainer = document.getElementById('medications-container');
    const addMedBtn = document.getElementById('add-medication-btn');
    const qrModal = document.getElementById('qr-modal');
    const bloodReportsContainer = document.getElementById('blood-reports-container');
    const addBloodBtn = document.getElementById('add-blood-btn');
    const recordCard = document.getElementById('medical-record-card');
    const checkupCard = document.getElementById('medical-checkup-card');
    const showRecordFormBtn = document.getElementById('show-record-form-btn');
    const showCheckupFormBtn = document.getElementById('show-checkup-form-btn');

    const btnScanCamera = document.getElementById('btn-scan-camera');
    const btnUploadQr = document.getElementById('btn-upload-qr');
    const qrFileInput = document.getElementById('qr-file-input');
    const cameraScannerContainer = document.getElementById('camera-scanner-container');
    const btnStopScan = document.getElementById('btn-stop-scan');
    const receivedRecordContainer = document.getElementById('received-record-container');
    const receivedRecordContent = document.getElementById('received-record-content');
    const btnClearReceived = document.getElementById('btn-clear-received');

    function switchDoctorView(view) {
        const showCheckup = view === 'checkup';
        if (recordCard) recordCard.style.display = showCheckup ? 'none' : 'block';
        if (checkupCard) checkupCard.style.display = showCheckup ? 'block' : 'none';
        showRecordFormBtn?.classList.toggle('btn-primary', !showCheckup);
        showRecordFormBtn?.classList.toggle('btn-secondary', showCheckup);
        showCheckupFormBtn?.classList.toggle('btn-primary', showCheckup);
        showCheckupFormBtn?.classList.toggle('btn-secondary', !showCheckup);
    }

    async function renderQrForPayload(record, successMessage) {
        const encryptedPayload = await Crypto.packForQR(record);
        const useServerQr = encryptedPayload.length > 2000;
        
        // Dynamic QR size — larger display for denser payloads improves scannability
        let qrSize = 380;
        if (encryptedPayload.length > 2500) qrSize = 560;
        else if (encryptedPayload.length > 1500) qrSize = 460;

        // Build envelope
        const qrEnvelope = JSON.stringify({
            v: 1,
            type: 'medivault_record',
            doctor_id: record.doctor_id,
            doctor_name: record.doctor_name,
            payload: encryptedPayload
        });

        // Size guard — QR codes top out at ~4296 alphanumeric characters
        if (qrEnvelope.length > 4000) {
            Toast.show('Record too large for QR code. Please reduce content (fewer medications, shorter notes).', 'error');
            return;
        }

        if (useServerQr) {
            const qrImage = await QR.generateViaServer(encryptedPayload, qrEnvelope.length);
            document.getElementById('qr-image').innerHTML =
                `<img src="${qrImage}" alt="Medical Record QR Code" style="max-width: 100%; height: auto;" />`;
        } else {
            document.getElementById('qr-image').innerHTML = '';
            await QR.generateToElement('qr-image', qrEnvelope, qrSize);
        }

        qrModal.classList.add('active');
        Toast.show(successMessage, 'success');
    }

    function collectMedicalRecord() {
        const record = {
            id: App.generateId(),
            record_type: 'medical_record',
            patient_name: document.getElementById('patient-name').value.trim(),
            diagnosis: document.getElementById('diagnosis').value.trim(),
            symptoms: document.getElementById('symptoms').value.trim(),
            observations: document.getElementById('observations').value.trim(),
            scan_notes: document.getElementById('scan-notes').value.trim(),
            date: document.getElementById('record-date').value || new Date().toISOString().split('T')[0],
            doctor_name: App.getUser().name,
            doctor_id: App.getUser().id,
            medications: [],
            blood_reports: {}
        };

        medsContainer.querySelectorAll('.med-row').forEach((row) => {
            const name = row.querySelector('.med-name')?.value?.trim();
            const dose = row.querySelector('.med-dose')?.value?.trim();
            const duration = row.querySelector('.med-duration')?.value?.trim();
            if (name) record.medications.push({ name, dose, duration });
        });

        bloodReportsContainer.querySelectorAll('.med-row').forEach((row) => {
            const name = row.querySelector('.blood-name')?.value?.trim();
            const value = row.querySelector('.blood-value')?.value?.trim();
            if (name && value) record.blood_reports[name] = value;
        });

        return record;
    }

    function collectCheckupRecord() {
        const vitals = {
            Height: document.getElementById('checkup-height').value.trim(),
            Weight: document.getElementById('checkup-weight').value.trim(),
            'Blood Pressure': document.getElementById('checkup-bp').value.trim(),
            Pulse: document.getElementById('checkup-pulse').value.trim(),
            'Blood Sugar': document.getElementById('checkup-blood-sugar').value.trim()
        };

        const bloodReports = {};
        Object.entries(vitals).forEach(([key, value]) => {
            if (value) bloodReports[key] = value;
        });

        // Use standard keys (diagnosis, symptoms, etc) and omit duplicates to reduce QR density.
        // patient.js supports both as fallbacks.
        return {
            id: App.generateId(),
            record_type: 'medical_checkup',
            patient_name: document.getElementById('checkup-patient-name').value.trim(),
            diagnosis: document.getElementById('checkup-title').value.trim(),
            symptoms: document.getElementById('checkup-summary').value.trim(),
            observations: document.getElementById('checkup-analysis').value.trim(),
            scan_notes: document.getElementById('checkup-recommendations').value.trim(),
            
            checkup_followup: document.getElementById('checkup-followup').value.trim(),
            vitals,
            date: document.getElementById('checkup-date').value || new Date().toISOString().split('T')[0],
            doctor_name: App.getUser().name,
            doctor_id: App.getUser().id,
            medications: [],
            blood_reports: bloodReports
        };
    }

    addMedBtn?.addEventListener('click', () => {
        const row = document.createElement('div');
        row.className = 'med-row';
        row.innerHTML = `
            <div class="form-group">
                <input type="text" class="form-input med-name" placeholder="Medication name" />
            </div>
            <div class="form-group">
                <input type="text" class="form-input med-dose" placeholder="Dosage" />
            </div>
            <div class="form-group">
                <input type="text" class="form-input med-duration" placeholder="Duration" />
            </div>
            <button type="button" class="remove-med-btn" onclick="this.closest('.med-row').remove()">X</button>
        `;
        medsContainer.appendChild(row);
    });

    addBloodBtn?.addEventListener('click', () => {
        const row = document.createElement('div');
        row.className = 'med-row';
        row.style.gridTemplateColumns = '1fr 1fr auto';
        row.innerHTML = `
            <div class="form-group">
                <input type="text" class="form-input blood-name" placeholder="Test name (e.g., Hemoglobin)" />
            </div>
            <div class="form-group">
                <input type="text" class="form-input blood-value" placeholder="Value (e.g., 14.5 g/dL)" />
            </div>
            <button type="button" class="remove-med-btn" onclick="this.closest('.med-row').remove()">X</button>
        `;
        bloodReportsContainer.appendChild(row);
    });

    form?.addEventListener('submit', async (e) => {
        e.preventDefault();
        const submitBtn = form.querySelector('button[type="submit"]');
        const originalText = submitBtn.innerHTML;
        submitBtn.innerHTML = '<span class="spinner"></span> Generating...';
        submitBtn.disabled = true;

        try {
            const record = collectMedicalRecord();
            if (!record.patient_name || !record.diagnosis) {
                Toast.show('Patient name and diagnosis are required', 'error');
                return;
            }
            await renderQrForPayload(record, 'QR code generated! Patient can scan to import.');
        } catch (error) {
            console.error('QR generation error:', error);
            Toast.show(error.message || 'Failed to generate QR code', 'error');
        } finally {
            submitBtn.innerHTML = originalText;
            submitBtn.disabled = false;
        }
    });

    checkupForm?.addEventListener('submit', async (e) => {
        e.preventDefault();
        const submitBtn = checkupForm.querySelector('button[type="submit"]');
        const originalText = submitBtn.innerHTML;
        submitBtn.innerHTML = '<span class="spinner"></span> Generating...';
        submitBtn.disabled = true;

        try {
            const record = collectCheckupRecord();
            if (!record.patient_name || !record.diagnosis) {
                Toast.show('Patient name and checkup title are required', 'error');
                return;
            }
            await renderQrForPayload(record, 'Medical checkup QR generated! Patient can scan to import.');
        } catch (error) {
            console.error('Checkup QR generation error:', error);
            Toast.show(error.message || 'Failed to generate medical checkup QR code', 'error');
        } finally {
            submitBtn.innerHTML = originalText;
            submitBtn.disabled = false;
        }
    });

    document.getElementById('close-qr-modal')?.addEventListener('click', () => {
        qrModal.classList.remove('active');
    });

    qrModal?.addEventListener('click', (e) => {
        if (e.target === qrModal) qrModal.classList.remove('active');
    });

    document.getElementById('download-qr')?.addEventListener('click', () => {
        const img = document.querySelector('#qr-image img') || document.querySelector('#qr-image canvas');
        if (!img) return;
        const link = document.createElement('a');
        link.href = img.tagName === 'CANVAS' ? img.toDataURL('image/png') : img.src;
        link.download = `medivault-record-${Date.now()}.png`;
        link.click();
        Toast.show('QR code downloaded', 'success');
    });

    document.getElementById('reset-form')?.addEventListener('click', () => {
        form.reset();
        medsContainer.querySelectorAll('.med-row').forEach((row, i) => { if (i > 0) row.remove(); });
        bloodReportsContainer.innerHTML = '';
        Toast.show('Form cleared', 'info');
    });

    document.getElementById('reset-checkup-form')?.addEventListener('click', () => {
        checkupForm?.reset();
        const checkupDate = document.getElementById('checkup-date');
        if (checkupDate) checkupDate.value = new Date().toISOString().split('T')[0];
        Toast.show('Checkup form cleared', 'info');
    });

    const dateInput = document.getElementById('record-date');
    if (dateInput) dateInput.value = new Date().toISOString().split('T')[0];
    const checkupDateInput = document.getElementById('checkup-date');
    if (checkupDateInput) checkupDateInput.value = new Date().toISOString().split('T')[0];

    showRecordFormBtn?.addEventListener('click', () => switchDoctorView('record'));
    showCheckupFormBtn?.addEventListener('click', () => switchDoctorView('checkup'));

    btnScanCamera?.addEventListener('click', async () => {
        cameraScannerContainer.style.display = 'block';
        receivedRecordContainer.style.display = 'none';

        await QR.startScanner('qr-scanner', async (decodedText) => {
            try {
                const parsed = JSON.parse(decodedText);
                if (parsed.type !== 'medivault_record' || !parsed.payload) {
                    Toast.show('Invalid QR code format', 'error');
                    return;
                }
                const record = await Crypto.unpackFromQR(decodedText);
                displayReceivedRecord(record);
                Toast.show('Medical record received successfully!', 'success');
            } catch (err) {
                console.error('Decryption error:', err);
                Toast.show('Failed to decrypt: ' + err.message, 'error');
            }
        });
    });

    btnStopScan?.addEventListener('click', () => {
        QR.stopScanner();
        cameraScannerContainer.style.display = 'none';
    });

    btnUploadQr?.addEventListener('click', () => {
        qrFileInput.click();
    });

    qrFileInput?.addEventListener('change', async (e) => {
        const file = e.target.files[0];
        if (!file) return;

        try {
            const decodedText = await QR.scanFile(file);
            const parsed = QR.parseQRData(decodedText);
            if (!parsed || !parsed.payload) {
                Toast.show('Invalid QR code format', 'error');
                return;
            }
            const record = await Crypto.unpackFromQR(decodedText);
            displayReceivedRecord(record);
            Toast.show('Medical record received successfully!', 'success');
        } catch (err) {
            console.error('File scan error:', err);
            Toast.show('Failed to decrypt: ' + err.message, 'error');
        }

        qrFileInput.value = '';
    });

    btnClearReceived?.addEventListener('click', () => {
        receivedRecordContainer.style.display = 'none';
        receivedRecordContent.innerHTML = '';
    });

    function displayReceivedRecord(record) {
        const isCheckup = record.record_type === 'medical_checkup';
        let html = `
            <div class="received-record">
                <div style="display: grid; grid-template-columns: 1fr 1fr; gap: 12px; margin-bottom: 16px;">
                    <div><strong>Patient:</strong> ${record.patient_name || 'N/A'}</div>
                    <div><strong>Date:</strong> ${record.date || 'N/A'}</div>
                </div>
                <div style="margin-bottom: 12px;">
                    <strong>${isCheckup ? 'Checkup Title' : 'Diagnosis'}:</strong>
                    <p style="color: var(--text-secondary); margin-top: 4px;">${record.diagnosis || record.checkup_title || 'N/A'}</p>
                </div>
                <div style="margin-bottom: 12px;">
                    <strong>${isCheckup ? 'Summary' : 'Symptoms'}:</strong>
                    <p style="color: var(--text-secondary); margin-top: 4px;">${record.symptoms || record.checkup_summary || 'N/A'}</p>
                </div>
        `;

        if (record.medications && record.medications.length > 0) {
            html += `<div style="margin-bottom: 12px;"><strong>Medications:</strong><ul style="color: var(--text-secondary); margin-top: 4px; padding-left: 20px;">`;
            record.medications.forEach((med) => {
                html += `<li>${med.name}${med.dose ? ` - ${med.dose}` : ''}${med.duration ? ` (${med.duration})` : ''}</li>`;
            });
            html += `</ul></div>`;
        }

        if (record.blood_reports && Object.keys(record.blood_reports).length > 0) {
            html += `<div style="margin-bottom: 12px;"><strong>${isCheckup ? 'Vitals / Measurements' : 'Blood Reports'}:</strong><ul style="color: var(--text-secondary); margin-top: 4px; padding-left: 20px;">`;
            Object.entries(record.blood_reports).forEach(([test, value]) => {
                html += `<li>${test}: ${value}</li>`;
            });
            html += `</ul></div>`;
        }

        if (record.scan_notes) {
            html += `<div style="margin-bottom: 12px;"><strong>${isCheckup ? 'Recommendations' : 'Scan/Test Notes'}:</strong><p style="color: var(--text-secondary); margin-top: 4px;">${record.scan_notes}</p></div>`;
        }

        if (record.observations) {
            html += `<div style="margin-bottom: 12px;"><strong>${isCheckup ? 'Medical Analysis' : 'Observations'}:</strong><p style="color: var(--text-secondary); margin-top: 4px;">${record.observations}</p></div>`;
        }

        if (record.checkup_followup) {
            html += `<div style="margin-bottom: 12px;"><strong>Follow-up:</strong><p style="color: var(--text-secondary); margin-top: 4px;">${record.checkup_followup}</p></div>`;
        }

        if (record.doctor_name) {
            html += `
                <div style="margin-top: 16px; padding-top: 12px; border-top: 1px solid rgba(139, 92, 246, 0.3);">
                    <strong>Record created by:</strong> ${record.doctor_name}
                    ${record.doctor_id ? `<span style="color: var(--text-secondary); font-size: 0.85rem;">(ID: ${record.doctor_id})</span>` : ''}
                </div>
            `;
        }

        html += `</div>`;
        receivedRecordContent.innerHTML = html;
        receivedRecordContainer.style.display = 'block';
    }
});
