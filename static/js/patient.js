/* ═══════════════════════════════════════════════════════════════
   MediVault — Patient Dashboard & Record View Logic
   Handles timeline, QR scanning/import, record viewing, AI summary,
   and data sharing. All data stays in IndexedDB on patient device.
   ═══════════════════════════════════════════════════════════════ */

onReady(() => {
    // ─── Patient Dashboard ─────────────────────────────────────
    if (document.getElementById('patient-dashboard')) {
        if (!App.requireAuth('patient')) return;
        App.initNavbar();
        initPatientDashboard();
    }

    if (document.getElementById('medical-checkups-page')) {
        if (!App.requireAuth('patient')) return;
        App.initNavbar();
        initMedicalCheckupsPage();
    }

    // ─── Record View Page ──────────────────────────────────────
    if (document.getElementById('record-view-page')) {
        if (!App.requireAuth('patient')) return;
        App.initNavbar();
        initRecordView();
    }
});

// ═══════════════════════════════════════════════════════════════
// PATIENT DASHBOARD
// ═══════════════════════════════════════════════════════════════

async function initPatientDashboard() {
    await loadDashboardStats();
    await loadTimeline();
    await loadCheckupsPreview();
    initScannerModal();
    initManualImport();
    initShareAllQR();
    loadAuditLogs();
}

// ─── Load Stats ────────────────────────────────────────────────
async function loadDashboardStats() {
    try {
        const records = await MediDB.getAllRecords();
        const medicalRecords = records.filter(r => (r.record_type || 'medical_record') !== 'medical_checkup');
        const count = records.length;

        document.getElementById('stat-total-records').textContent = count;

        // Find most recent record
        if (medicalRecords.length > 0) {
            const latest = medicalRecords[0];
            document.getElementById('stat-last-visit').textContent =
                App.formatDate(latest.date || latest.imported_at);

            // Count unique doctors
            const doctors = new Set(medicalRecords.map(r => r.doctor_name).filter(Boolean));
            document.getElementById('stat-doctors').textContent = doctors.size;
        }
    } catch (err) {
        console.error('Failed to load stats:', err);
    }
}

// ─── Load Timeline ─────────────────────────────────────────────
async function loadTimeline() {
    const container = document.getElementById('timeline-container');
    if (!container) return;

    try {
        const records = (await MediDB.getAllRecords())
            .filter(record => (record.record_type || 'medical_record') !== 'medical_checkup');

        if (records.length === 0) {
            container.innerHTML = `
                <div class="empty-state">
                    <div class="empty-icon">📋</div>
                    <h3>No Records Yet</h3>
                    <p>Scan a QR code from your doctor to import your first medical record.</p>
                    <button class="btn btn-primary" onclick="document.getElementById('scan-modal').classList.add('active')">
                        📷 Scan QR Code
                    </button>
                </div>
            `;
            return;
        }

        const tagColors = ['tag-teal', 'tag-purple', 'tag-pink', 'tag-blue', 'tag-orange'];

        container.innerHTML = '<div class="timeline">' + records.map((record, i) => {
            const tags = [];
            if (record.diagnosis) tags.push(record.diagnosis);
            if (record.medications?.length) tags.push(`${record.medications.length} medications`);
            if (record.blood_reports && Object.keys(record.blood_reports).length) tags.push('Blood Report');
            if (record.scan_notes) tags.push('Scan/Test');

            return `
                <div class="timeline-item">
                    <div class="timeline-dot"></div>
                    <div class="timeline-card" onclick="viewRecord('${record.id}')">
                        <div class="timeline-date">${App.formatDate(record.date || record.imported_at)}</div>
                        <div class="timeline-title">${record.diagnosis || 'Medical Record'}</div>
                        <div class="timeline-doctor">👨‍⚕️ Dr. ${record.doctor_name || 'Unknown'}</div>
                        <div class="timeline-tags">
                            ${tags.map((t, j) => `<span class="tag ${tagColors[j % tagColors.length]}">${t}</span>`).join('')}
                        </div>
                    </div>
                </div>
            `;
        }).join('') + '</div>';

    } catch (err) {
        console.error('Failed to load timeline:', err);
        container.innerHTML = '<p style="color: var(--danger);">Error loading records.</p>';
    }
}

// ─── Navigate to record view ───────────────────────────────────
function viewRecord(id) {
    window.location.href = `/patient/record?id=${id}`;
}

function openCheckupScanModal() {
    const scanModal = document.getElementById('scan-modal');
    if (!scanModal) return;

    scanModal.classList.add('active');
    startQRScanner();
}

async function loadCheckupsPreview() {
    const container = document.getElementById('checkups-preview-container');
    if (!container) return;

    try {
        const checkups = (await MediDB.getAllRecords())
            .filter(record => (record.record_type || 'medical_record') === 'medical_checkup')
            .slice(0, 3);

        if (checkups.length === 0) {
            container.innerHTML = `
                <div class="empty-state" style="padding: 20px;">
                    <div class="empty-icon">🩺</div>
                    <h3>No Checkups Yet</h3>
                    <p>Medical checkup analyses shared by doctors will appear here.</p>
                </div>
            `;
            return;
        }

        container.innerHTML = checkups.map(checkup => `
            <div class="timeline-card" style="margin-bottom: 12px; cursor: pointer;" onclick="viewRecord('${checkup.id}')">
                <div class="timeline-date">${App.formatDate(checkup.date || checkup.imported_at)}</div>
                <div class="timeline-title">${checkup.diagnosis || checkup.checkup_title || 'Medical Checkup'}</div>
                <div class="timeline-doctor">ðŸ‘¨â€âš•ï¸ Dr. ${checkup.doctor_name || 'Unknown'}</div>
            </div>
        `).join('');
    } catch (err) {
        console.error('Failed to load checkups preview:', err);
        container.innerHTML = '<p style="color: var(--danger); padding: 20px;">Error loading checkups.</p>';
    }
}

async function initMedicalCheckupsPage() {
    const container = document.getElementById('medical-checkups-container');
    if (!container) return;

    try {
        const checkups = (await MediDB.getAllRecords())
            .filter(record => (record.record_type || 'medical_record') === 'medical_checkup');

        if (checkups.length === 0) {
            container.innerHTML = `
                <div class="empty-state">
                    <div class="empty-icon">🩺</div>
                    <h3>No Medical Checkups Stored</h3>
                    <p>Ask your doctor to generate a medical checkup QR to store it here.</p>
                </div>
            `;
            return;
        }

        container.innerHTML = checkups.map(checkup => `
            <div class="timeline-card" style="margin-bottom: 16px; cursor: pointer;" onclick="viewRecord('${checkup.id}')">
                <div class="timeline-date">${App.formatDate(checkup.date || checkup.imported_at)}</div>
                <div class="timeline-title">${checkup.diagnosis || checkup.checkup_title || 'Medical Checkup'}</div>
                <div class="timeline-doctor">ðŸ‘¨â€âš•ï¸ Dr. ${checkup.doctor_name || 'Unknown'}</div>
                <div class="timeline-tags">
                    <span class="tag tag-purple">Checkup</span>
                    ${checkup.checkup_followup ? `<span class="tag tag-blue">${checkup.checkup_followup}</span>` : ''}
                </div>
            </div>
        `).join('');
    } catch (err) {
        console.error('Failed to load medical checkups:', err);
        container.innerHTML = '<p style="color: var(--danger);">Error loading medical checkups.</p>';
    }
}

// ─── QR Scanner Modal ──────────────────────────────────────────
function initScannerModal() {
    const scanModal = document.getElementById('scan-modal');
    const startScanBtn = document.getElementById('start-scan-btn');
    const closeScanBtn = document.getElementById('close-scan-modal');

    if (!scanModal) return;

    startScanBtn?.addEventListener('click', () => {
        scanModal.classList.add('active');
        startQRScanner();
    });

    closeScanBtn?.addEventListener('click', () => {
        QR.stopScanner();
        scanModal.classList.remove('active');
    });

    scanModal.addEventListener('click', (e) => {
        if (e.target === scanModal) {
            QR.stopScanner();
            scanModal.classList.remove('active');
        }
    });

    const fileInput = document.getElementById('qr-file-input');
    if (fileInput) {
        fileInput.addEventListener('change', async (e) => {
            if (e.target.files && e.target.files.length > 0) {
                const file = e.target.files[0];
                try {
                    const decodedText = await QR.scanFile(file);
                    await handleDecodedQRText(decodedText);
                } catch (err) {
                    console.error('File scan error:', err);
                    Toast.show('Could not read QR code from image.', 'error');
                }

                // reset
                e.target.value = '';
            }
        });
    }
}

async function handleDecodedQRText(decodedText) {
    try {
        Toast.show('QR code detected! Importing record...', 'info');

        // Decrypt the QR data
        const result = await Crypto.unpackFromQR(decodedText);

        if (!result) {
            Toast.show('Invalid QR code format', 'error');
            return;
        }

        // Handle all-records bundle
        if (result.type === 'medivault_all_records' && Array.isArray(result.records)) {
            let imported = 0;
            for (const record of result.records) {
                try {
                    await MediDB.addRecord(record);
                    imported++;
                } catch (e) {
                    console.warn('Skipping duplicate or invalid record:', e);
                }
            }
            Toast.show(`Imported ${imported} of ${result.records.length} records successfully!`, 'success');
        } else {
            // Single record
            await MediDB.addRecord(result);
            const successMessage = (result.record_type || 'medical_record') === 'medical_checkup'
                ? 'Medical checkup imported successfully!'
                : 'Medical record imported successfully!';
            Toast.show(successMessage, 'success');
        }

        // Close modal and refresh
        const scanModal = document.getElementById('scan-modal');
        if (scanModal) scanModal.classList.remove('active');
        await loadDashboardStats();
        await loadTimeline();
        await loadCheckupsPreview();
        if (typeof initMedicalCheckupsPage === 'function') {
            await initMedicalCheckupsPage();
        }

    } catch (error) {
        console.error('Import error:', error);
        Toast.show('Failed to import record: ' + error.message, 'error');
    }
}

async function startQRScanner() {
    const scannerEl = document.getElementById('qr-scanner');
    if (!scannerEl) return;
    scannerEl.innerHTML = '';

    await QR.startScanner('qr-scanner', async (decodedText) => {
        await handleDecodedQRText(decodedText);
    });
}

// ─── Manual Import (paste QR data) ─────────────────────────────
function initManualImport() {
    const importBtn = document.getElementById('manual-import-btn');
    const importModal = document.getElementById('import-modal');

    importBtn?.addEventListener('click', () => {
        if (importModal) importModal.classList.add('active');
    });

    document.getElementById('close-import-modal')?.addEventListener('click', () => {
        importModal?.classList.remove('active');
    });

    document.getElementById('import-data-btn')?.addEventListener('click', async () => {
        const textarea = document.getElementById('import-data-text');
        const rawData = textarea?.value?.trim();
        if (!rawData) {
            Toast.show('Please paste the QR data', 'warning');
            return;
        }

        try {
            const record = await Crypto.unpackFromQR(rawData);
            await MediDB.addRecord(record);
            Toast.show('Record imported successfully!', 'success');
            importModal?.classList.remove('active');
            textarea.value = '';
            await loadDashboardStats();
            await loadTimeline();
            await loadCheckupsPreview();
            await initMedicalCheckupsPage();
        } catch (err) {
            console.error('Manual import error:', err);
            Toast.show('Invalid data format. Please check and try again.', 'error');
        }
    });
}

// ─── Audit Logs ────────────────────────────────────────────────
async function loadAuditLogs() {
    const container = document.getElementById('audit-logs-container');
    if (!container) return;

    try {
        const data = await App.api('/api/audit-logs');
        const logs = data.logs || [];

        if (logs.length === 0) {
            container.innerHTML = '<p class="empty-state" style="padding: 20px;">No sharing history yet.</p>';
            return;
        }

        container.innerHTML = '<ul class="audit-list">' + logs.map(log => `
            <li class="audit-item">
                <div class="audit-icon">📤</div>
                <div class="audit-info">
                    <div class="audit-text">Shared with <strong>Dr. ${log.doctor_name}</strong> — ${log.purpose}</div>
                    <div class="audit-time">${App.formatDateTime(log.timestamp)}</div>
                </div>
            </li>
        `).join('') + '</ul>';
    } catch (err) {
        container.innerHTML = '<p style="color: var(--text-muted); padding: 20px;">Unable to load audit logs.</p>';
    }
}


// ═══════════════════════════════════════════════════════════════
// RECORD VIEW
// ═══════════════════════════════════════════════════════════════

async function initRecordView() {
    const params = new URLSearchParams(window.location.search);
    const recordId = params.get('id');

    if (!recordId) {
        Toast.show('No record ID specified', 'error');
        window.location.href = '/patient/dashboard';
        return;
    }

    try {
        const record = await MediDB.getRecord(recordId);
        if (!record) {
            Toast.show('Record not found', 'error');
            window.location.href = '/patient/dashboard';
            return;
        }

        renderRecord(record);
        initAISummary(record);
        initShareButton(record);
        initQRShareButton(record);
        initDeleteButton(record);
    } catch (err) {
        console.error('Error loading record:', err);
        Toast.show('Failed to load record', 'error');
    }
}

// ─── Render Record Details ─────────────────────────────────────
function renderRecord(record) {
    const isCheckup = (record.record_type || 'medical_record') === 'medical_checkup';
    const typeBadge = document.getElementById('record-type-badge');
    const primaryTitle = document.getElementById('section-primary-title');
    const medicationsTitle = document.getElementById('section-medications-title');
    const bloodTitle = document.getElementById('section-blood-title');
    const scanTitle = document.getElementById('section-scan-title');
    const observationsTitle = document.getElementById('section-observations-title');

    if (typeBadge) {
        typeBadge.textContent = isCheckup ? 'Medical Checkup' : 'Medical Record';
        typeBadge.className = isCheckup ? 'tag tag-purple' : 'tag tag-teal';
    }
    if (primaryTitle) primaryTitle.textContent = isCheckup ? 'Checkup Summary' : 'Symptoms';
    if (medicationsTitle) medicationsTitle.textContent = isCheckup ? 'Follow-up Plan' : 'Medications';
    if (bloodTitle) bloodTitle.textContent = isCheckup ? 'Vitals & Measurements' : 'Blood Report Values';
    if (scanTitle) scanTitle.textContent = isCheckup ? 'Recommendations' : 'Scan / Test Notes';
    if (observationsTitle) observationsTitle.textContent = isCheckup ? 'Medical Analysis' : "Doctor's Observations";

    // Header
    document.getElementById('record-diagnosis').textContent =
        record.checkup_title || record.diagnosis || (isCheckup ? 'Medical Checkup' : 'Medical Record');
    document.getElementById('record-date').textContent = App.formatDate(record.date || record.imported_at);
    document.getElementById('record-doctor').textContent = `Dr. ${record.doctor_name || 'Unknown'}`;
    document.getElementById('record-patient').textContent = record.patient_name || 'Patient';

    // Symptoms
    const symptomsEl = document.getElementById('record-symptoms');
    if (symptomsEl) {
        symptomsEl.textContent = isCheckup
            ? (record.checkup_summary || record.symptoms || 'No checkup summary recorded')
            : (record.symptoms || 'No symptoms recorded');
    }

    // Observations
    const obsEl = document.getElementById('record-observations');
    if (obsEl) {
        obsEl.textContent = isCheckup
            ? (record.checkup_analysis || record.observations || 'No medical analysis recorded')
            : (record.observations || 'No observations recorded');
    }

    // Medications table
    const medBody = document.getElementById('med-table-body');
    if (medBody) {
        if (!isCheckup && record.medications && record.medications.length > 0) {
            medBody.innerHTML = record.medications.map(med => `
                <tr>
                    <td><strong>${med.name || '—'}</strong></td>
                    <td>${med.dose || '—'}</td>
                    <td>${med.duration || '—'}</td>
                </tr>
            `).join('');
        } else if (isCheckup) {
            medBody.innerHTML = `
                <tr>
                    <td colspan="3" style="text-align:left; line-height: 1.7;">
                        <strong>Recommendations:</strong> ${record.checkup_recommendations || 'No follow-up recommendations recorded'}
                        <br><br>
                        <strong>Follow-up:</strong> ${record.checkup_followup || 'No follow-up date recorded'}
                    </td>
                </tr>
            `;
        } else {
            medBody.innerHTML = '<tr><td colspan="3" style="text-align:center; color: var(--text-muted);">No medications recorded</td></tr>';
        }
    }

    // Blood reports
    const bloodGrid = document.getElementById('blood-report-grid');
    if (bloodGrid) {
        const reports = isCheckup
            ? ((record.vitals && Object.keys(record.vitals).length > 0) ? record.vitals : (record.blood_reports || {}))
            : (record.blood_reports || {});
        const keys = Object.keys(reports);

        if (keys.length > 0) {
            bloodGrid.innerHTML = keys.map(key => {
                const value = reports[key];
                const numVal = parseFloat(value);
                let statusClass = '';

                // Simple normal range checking
                const ranges = {
                    'hemoglobin': [12, 17.5], 'rbc': [4.5, 5.5], 'wbc': [4000, 11000],
                    'platelets': [150000, 400000], 'glucose': [70, 100], 'creatinine': [0.6, 1.2],
                    'cholesterol': [0, 200], 'hba1c': [4, 5.7], 'tsh': [0.4, 4.0],
                    'blood_sugar': [70, 100]
                };

                const cleanKey = key.toLowerCase().replace(/\s+/g, '_');
                if (ranges[cleanKey] && !isNaN(numVal)) {
                    const [min, max] = ranges[cleanKey];
                    statusClass = (numVal >= min && numVal <= max) ? 'normal' : 'abnormal';
                }

                return `
                    <div class="blood-item">
                        <div class="blood-item-label">${key}</div>
                        <div class="blood-item-value ${statusClass}">${value}</div>
                    </div>
                `;
            }).join('');
        } else {
            bloodGrid.innerHTML = '<p style="color: var(--text-muted); grid-column: 1/-1;">No blood report data</p>';
        }
    }

    // Scan notes
    const scanEl = document.getElementById('record-scan-notes');
    if (scanEl) {
        scanEl.textContent = isCheckup
            ? (record.checkup_recommendations || record.scan_notes || 'No recommendations recorded')
            : (record.scan_notes || 'No scan/test notes recorded');
    }
}

// ─── AI Summary ────────────────────────────────────────────────
function initAISummary(record) {
    const btn = document.getElementById('ai-summary-btn');
    const resultContainer = document.getElementById('ai-summary-result');
    if (!btn) return;

    btn.addEventListener('click', async () => {
        btn.disabled = true;
        btn.innerHTML = '<span class="spinner"></span> Analyzing with AI...';
        resultContainer.innerHTML = '';

        try {
            const result = await AI.summarizeRecord(record);

            if (result.success) {
                const note = result.isLocal ?
                    '<p style="font-size:0.75rem; color: var(--text-muted); margin-bottom: 12px;">ℹ️ Generated using local analysis engine. Add your Grok API key in .env for AI-powered summaries.</p>' : '';

                resultContainer.innerHTML = `
                    <div class="ai-result">
                        <h4>🧠 AI Medical Summary</h4>
                        ${note}
                        ${AI.renderSummary(result.summary)}
                    </div>
                `;
                document.querySelector('.ai-summary-section').classList.add('has-summary');
            } else {
                Toast.show(result.error || 'AI summary failed', 'error');
            }
        } catch (err) {
            Toast.show('Failed to generate summary', 'error');
        } finally {
            btn.disabled = false;
            btn.innerHTML = '🧠 Summarize with AI';
        }
    });
}

// ─── Share Record ──────────────────────────────────────────────
function initShareButton(record) {
    const shareBtn = document.getElementById('share-record-btn');
    const shareModal = document.getElementById('share-modal');
    if (!shareBtn || !shareModal) return;

    shareBtn.addEventListener('click', async () => {
        shareModal.classList.add('active');
        await loadDoctorsList(record);
    });

    document.getElementById('close-share-modal')?.addEventListener('click', () => {
        shareModal.classList.remove('active');
    });

    shareModal.addEventListener('click', (e) => {
        if (e.target === shareModal) shareModal.classList.remove('active');
    });
}

// ─── QR Share Record ───────────────────────────────────────────
function initQRShareButton(record) {
    const qrShareBtn = document.getElementById('qr-share-record-btn');
    const qrShareModal = document.getElementById('qr-share-modal');
    if (!qrShareBtn || !qrShareModal) return;

    qrShareBtn.addEventListener('click', async () => {
        qrShareModal.classList.add('active');
        await generateQRShareCode(record);
    });

    document.getElementById('close-qr-share-modal')?.addEventListener('click', () => {
        qrShareModal.classList.remove('active');
    });

    document.getElementById('close-qr-share-done')?.addEventListener('click', () => {
        qrShareModal.classList.remove('active');
    });

    qrShareModal.addEventListener('click', (e) => {
        if (e.target === qrShareModal) qrShareModal.classList.remove('active');
    });

    // Download QR
    document.getElementById('download-qr-share')?.addEventListener('click', () => {
        const img = document.querySelector('#qr-share-image img') ||
                    document.querySelector('#qr-share-image canvas');
        if (!img) return;

        const link = document.createElement('a');
        if (img.tagName === 'CANVAS') {
            link.href = img.toDataURL('image/png');
        } else {
            link.href = img.src;
        }
        link.download = `medivault-record-${record.id}-${Date.now()}.png`;
        link.click();
        Toast.show('QR code downloaded', 'success');
    });
}

async function generateQRShareCode(record) {
    const qrContainer = document.getElementById('qr-share-image');
    if (!qrContainer) return;

    qrContainer.innerHTML = '<div class="spinner"></div>';

    try {
        // Encrypt the record for QR transfer (includes emergency_profile if present)
        const encryptedPayload = await Crypto.packForQR(record);

        // Create the envelope format
        const qrData = JSON.stringify({
            v: 1,
            type: 'medivault_record',
            doctor_id: record.doctor_id || 'patient_shared',
            doctor_name: record.doctor_name || 'Shared by Patient',
            payload: encryptedPayload
        });

        // Size guard — QR codes cannot hold more than ~4296 alphanumeric characters
        if (qrData.length > 4000) {
            qrContainer.innerHTML = `
                <div style="padding: 20px; text-align: center;">
                    <p style="color: var(--warning); margin-bottom: 12px;">⚠️ Record too large for a single QR code (${qrData.length} chars).</p>
                    <p style="color: var(--text-secondary); font-size: 0.85rem;">Try sharing individual records or use the "Share with Doctor" option instead.</p>
                </div>`;
            Toast.show('Record too large for QR code', 'warning');
            return;
        }

        // Dynamic QR size — larger display for denser payloads
        let qrSize = 400;
        if (qrData.length > 2500) qrSize = 560;
        else if (qrData.length > 1500) qrSize = 460;

        // Generate QR code
        qrContainer.innerHTML = '';
        await QR.generateToElement('qr-share-image', qrData, qrSize);

        const hasEmergencyProfile = !!record.emergency_profile;
        const emergencyMsg = hasEmergencyProfile ? ' (includes emergency profile)' : '';
        Toast.show('QR code generated! Doctor can scan this' + emergencyMsg + '.', 'success');
    } catch (err) {
        console.error('QR share generation error:', err);
        qrContainer.innerHTML = '<p style="color: var(--danger); text-align: center;">Failed to generate QR code</p>';
        Toast.show('Failed to generate QR code', 'error');
    }
}

async function loadDoctorsList(record) {
    const container = document.getElementById('doctors-list');
    if (!container) return;

    container.innerHTML = '<div class="skeleton" style="height: 60px; margin-bottom: 8px;"></div>'.repeat(3);

    try {
        const data = await App.api('/api/doctors');
        const doctors = data.doctors || [];

        if (doctors.length === 0) {
            container.innerHTML = '<p style="color: var(--text-muted); text-align: center; padding: 20px;">No doctors registered yet.</p>';
            return;
        }

        container.innerHTML = doctors.map(doc => `
            <div class="doctor-list-item" data-doctor-id="${doc.id}" data-doctor-name="${doc.name}">
                <div class="doctor-avatar">${doc.name.charAt(0).toUpperCase()}</div>
                <div>
                    <div style="font-weight: 600;">${doc.name}</div>
                    <div style="font-size: 0.8rem; color: var(--text-secondary);">${doc.email}</div>
                </div>
            </div>
        `).join('');

        // Click handler
        container.querySelectorAll('.doctor-list-item').forEach(item => {
            item.addEventListener('click', () => {
                container.querySelectorAll('.doctor-list-item').forEach(i => i.classList.remove('selected'));
                item.classList.add('selected');
            });
        });

        // Confirm share
        document.getElementById('confirm-share-btn')?.addEventListener('click', async () => {
            const selected = container.querySelector('.doctor-list-item.selected');
            const purpose = document.getElementById('share-purpose')?.value?.trim();

            if (!selected) {
                Toast.show('Please select a doctor', 'warning');
                return;
            }
            if (!purpose) {
                Toast.show('Please enter the purpose', 'warning');
                return;
            }

            try {
                const shareResponse = await App.api('/api/share-record', {
                    method: 'POST',
                    body: JSON.stringify({
                        doctor_id: selected.dataset.doctorId,
                        record_id: record.id,
                        purpose: purpose,
                        categories_shared: ['full_record']
                    })
                });

                // Include emergency profile with the shared record
                const recordWithEmergency = {
                    ...record,
                    emergency_profile: shareResponse.emergency_profile || null
                };

                // Generate QR code with emergency profile included
                await generateQRShareCode(recordWithEmergency);

                Toast.show(`Record shared with Dr. ${selected.dataset.doctorName} (includes emergency profile)`, 'success');
                document.getElementById('share-modal').classList.remove('active');
                // Show the QR share modal so doctor can scan
                document.getElementById('qr-share-modal').classList.add('active');
            } catch (err) {
                Toast.show('Failed to share record', 'error');
            }
        });

    } catch (err) {
        container.innerHTML = '<p style="color: var(--danger);">Failed to load doctors list.</p>';
    }
}

// ─── Delete Record ─────────────────────────────────────────────
function initDeleteButton(record) {
    const deleteBtn = document.getElementById('delete-record-btn');
    if (!deleteBtn) return;

    deleteBtn.addEventListener('click', async () => {
        if (!confirm('Are you sure you want to delete this record? This action cannot be undone.')) return;

        try {
            await MediDB.deleteRecord(record.id);
            Toast.show('Record deleted', 'success');
            setTimeout(() => {
                window.location.href = '/patient/dashboard';
            }, 1000);
        } catch (err) {
            Toast.show('Failed to delete record', 'error');
        }
    });
}

// ─── Share All Records QR ──────────────────────────────────────
function initShareAllQR() {
    const shareAllBtn = document.getElementById('share-all-qr-btn');
    const shareAllModal = document.getElementById('share-all-modal');
    const generateAllQrBtn = document.getElementById('generate-all-qr-btn');
    const downloadAllQrBtn = document.getElementById('download-all-qr-btn');
    const closeShareAllModal = document.getElementById('close-share-all-modal');

    if (!shareAllBtn || !shareAllModal) return;

    shareAllBtn.addEventListener('click', () => {
        shareAllModal.classList.add('active');
    });

    closeShareAllModal?.addEventListener('click', () => {
        shareAllModal.classList.remove('active');
    });

    shareAllModal.addEventListener('click', (e) => {
        if (e.target === shareAllModal) shareAllModal.classList.remove('active');
    });

    generateAllQrBtn?.addEventListener('click', async () => {
        await generateAllRecordsQR(generateAllQrBtn, downloadAllQrBtn);
    });

    downloadAllQrBtn?.addEventListener('click', () => {
        const img = document.querySelector('#share-all-qr-container img') ||
                    document.querySelector('#share-all-qr-container canvas');
        if (!img) return;

        const link = document.createElement('a');
        if (img.tagName === 'CANVAS') {
            link.href = img.toDataURL('image/png');
        } else {
            link.href = img.src;
        }
        link.download = `medivault-all-records-${Date.now()}.png`;
        link.click();
        Toast.show('QR code downloaded', 'success');
    });
}

async function generateAllRecordsQR(generateBtn, downloadBtn) {
    const container = document.getElementById('share-all-qr-container');
    if (!container) return;

    generateBtn.disabled = true;
    generateBtn.innerHTML = '<span class="spinner"></span> Generating...';

    try {
        // Get all records from IndexedDB
        const records = await MediDB.getAllRecords();

        if (records.length === 0) {
            container.innerHTML = '<p style="color: var(--text-muted); text-align: center;">No records to share. Add medical records first.</p>';
            return;
        }

        // Pack all records into a single encrypted payload
        const allRecordsData = {
            type: 'medivault_all_records',
            count: records.length,
            generated_at: new Date().toISOString(),
            records: records
        };

        const encryptedPayload = await Crypto.packForQR(allRecordsData);

        // Create the envelope format — use type medivault_all_records so scanner recognizes it
        const qrData = JSON.stringify({
            v: 1,
            type: 'medivault_all_records',
            payload: encryptedPayload
        });

        // Check size — warn early with helpful message
        if (qrData.length > 4000) {
            container.innerHTML = `
                <div style="text-align: center; padding: 20px;">
                    <p style="color: var(--warning); margin-bottom: 8px;">⚠️ ${records.length} records are too large for a single QR code</p>
                    <p style="color: var(--text-secondary); font-size: 0.85rem;">Total data: ${qrData.length} chars (max: ~4000)</p>
                    <p style="color: var(--text-secondary); font-size: 0.85rem; margin-top: 8px;">Please share individual records from the record view page instead.</p>
                </div>`;
            generateBtn.disabled = false;
            generateBtn.innerHTML = '🔐 Generate QR Code';
            return;
        }

        // Dynamic QR size for better scannability
        let qrSize = 380;
        if (qrData.length > 2500) qrSize = 520;
        else if (qrData.length > 1500) qrSize = 440;

        // Generate QR code
        container.innerHTML = '';
        await QR.generateToElement('share-all-qr-container', qrData, qrSize);

        downloadBtn.disabled = false;
        Toast.show(`QR code generated for ${records.length} record(s)`, 'success');

    } catch (err) {
        console.error('Share all QR error:', err);
        container.innerHTML = '<p style="color: var(--danger); text-align: center;">Failed to generate QR code</p>';
        Toast.show('Failed to generate QR code', 'error');
    } finally {
        generateBtn.disabled = false;
        generateBtn.innerHTML = '🔐 Generate QR Code';
    }
}
