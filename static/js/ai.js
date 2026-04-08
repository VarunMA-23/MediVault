/* ═══════════════════════════════════════════════════════════════
   MediVault — AI Summary Module (Grok AI Integration)
   Calls the backend proxy which forwards to Grok API.
   Data passes transiently through server — NEVER stored.
   AI only runs when explicitly triggered by the patient.
   ═══════════════════════════════════════════════════════════════ */

const AI = {
    // ─── Summarize a medical record via Grok AI ────────────────
    async summarizeRecord(recordData) {
        try {
            const response = await App.api('/api/ai-summary', {
                method: 'POST',
                body: JSON.stringify({ record_data: recordData })
            });

            return {
                success: true,
                summary: response.summary,
                provider: response.provider || 'ai'
            };
        } catch (error) {
            // If no remote provider is configured, fall back to local summary
            if (error.message.includes('not configured') || error.message.includes('No AI provider')) {
                console.log('Remote AI not available, using local summary engine');
                return {
                    success: true,
                    summary: this.localSummarize(recordData),
                    isLocal: true
                };
            }
            return {
                success: false,
                error: error.message
            };
        }
    },

    // ─── Local Fallback Summary Engine ─────────────────────────
    // Rule-based summary when Grok API key is not configured
    localSummarize(record) {
        const parts = [];

        // Diagnosis explanation
        if (record.diagnosis) {
            parts.push(`📋 **Condition Overview**\nThis record indicates a diagnosis of **${record.diagnosis}**.`);
        }

        // Symptoms
        if (record.symptoms) {
            parts.push(`🔍 **Reported Symptoms**\nThe following symptoms were noted: ${record.symptoms}.`);
        }

        // Medications breakdown
        if (record.medications && record.medications.length > 0) {
            let medText = '💊 **Medications Prescribed**\n';
            record.medications.forEach(med => {
                const name = med.name || med.medication || 'Unknown medication';
                const dose = med.dose || med.dosage || '';
                const duration = med.duration || '';
                medText += `• **${name}**`;
                if (dose) medText += ` — Dose: ${dose}`;
                if (duration) medText += ` — Duration: ${duration}`;
                medText += '\n';
            });
            parts.push(medText);
        }

        // Blood report analysis
        if (record.blood_reports && Object.keys(record.blood_reports).length > 0) {
            let bloodText = '🩸 **Blood Report Analysis**\n';
            const normals = [];
            const abnormals = [];

            const normalRanges = {
                'hemoglobin': { min: 12, max: 17.5, unit: 'g/dL' },
                'rbc': { min: 4.5, max: 5.5, unit: 'million/μL' },
                'wbc': { min: 4000, max: 11000, unit: '/μL' },
                'platelets': { min: 150000, max: 400000, unit: '/μL' },
                'glucose': { min: 70, max: 100, unit: 'mg/dL' },
                'fasting_glucose': { min: 70, max: 100, unit: 'mg/dL' },
                'creatinine': { min: 0.6, max: 1.2, unit: 'mg/dL' },
                'cholesterol': { min: 0, max: 200, unit: 'mg/dL' },
                'total_cholesterol': { min: 0, max: 200, unit: 'mg/dL' },
                'hdl': { min: 40, max: 60, unit: 'mg/dL' },
                'ldl': { min: 0, max: 100, unit: 'mg/dL' },
                'triglycerides': { min: 0, max: 150, unit: 'mg/dL' },
                'bp_systolic': { min: 90, max: 120, unit: 'mmHg' },
                'bp_diastolic': { min: 60, max: 80, unit: 'mmHg' },
                'hba1c': { min: 4, max: 5.7, unit: '%' },
                'tsh': { min: 0.4, max: 4.0, unit: 'mIU/L' },
                'uric_acid': { min: 3.5, max: 7.2, unit: 'mg/dL' },
                'bilirubin': { min: 0.1, max: 1.2, unit: 'mg/dL' },
                'sgpt': { min: 7, max: 56, unit: 'U/L' },
                'alt': { min: 7, max: 56, unit: 'U/L' },
                'sgot': { min: 10, max: 40, unit: 'U/L' },
                'ast': { min: 10, max: 40, unit: 'U/L' },
            };

            for (const [key, value] of Object.entries(record.blood_reports)) {
                const numVal = parseFloat(value);
                const cleanKey = key.toLowerCase().replace(/\s+/g, '_');
                const range = normalRanges[cleanKey];

                if (range && !isNaN(numVal)) {
                    if (numVal < range.min || numVal > range.max) {
                        const direction = numVal < range.min ? 'below' : 'above';
                        abnormals.push(`• **${key}**: ${value} (${direction} normal range of ${range.min}–${range.max} ${range.unit})`);
                    } else {
                        normals.push(`• **${key}**: ${value} ✓ (within normal range)`);
                    }
                } else {
                    normals.push(`• **${key}**: ${value}`);
                }
            }

            if (abnormals.length > 0) {
                bloodText += '⚠️ Values outside normal range:\n' + abnormals.join('\n') + '\n\n';
            }
            if (normals.length > 0) {
                bloodText += 'Values within normal range:\n' + normals.join('\n');
            }

            parts.push(bloodText);
        }

        // Scan/Test notes
        if (record.scan_notes) {
            parts.push(`🔬 **Scan/Test Notes**\n${record.scan_notes}`);
        }

        // Observations
        if (record.observations) {
            parts.push(`👨‍⚕️ **Doctor's Observations**\n${record.observations}`);
        }

        // General precautions
        parts.push(`⚡ **General Precautions**
• Follow the prescribed medication schedule strictly
• Attend all follow-up appointments as recommended
• Report any unusual symptoms or side effects to your doctor
• Maintain a healthy diet and adequate hydration
• Keep this record for your reference`);

        // Doctor & date info
        if (record.doctor_name) {
            parts.push(`📅 **Record Info**\nPrepared by Dr. ${record.doctor_name}${record.date ? ' on ' + record.date : ''}`);
        }

        return parts.join('\n\n');
    },

    // ─── Render AI summary as HTML ─────────────────────────────
    renderSummary(summaryText) {
        // Convert markdown-like formatting to HTML
        let html = summaryText
            .replace(/\*\*(.*?)\*\*/g, '<strong>$1</strong>')
            .replace(/^• (.*)$/gm, '<li>$1</li>')
            .replace(/^📋|^🔍|^💊|^🩸|^🔬|^👨‍⚕️|^⚡|^📅|^⚠️/gm, (match) => `<span class="summary-emoji">${match}</span>`)
            .replace(/\n\n/g, '</p><p>')
            .replace(/\n/g, '<br>');

        // Wrap list items in <ul>
        html = html.replace(/(<li>.*?<\/li>(\s*<br>)?)+/g, (match) => `<ul>${match}</ul>`);

        return `<div class="ai-summary-content"><p>${html}</p></div>`;
    }
};
