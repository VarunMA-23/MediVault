/* ═══════════════════════════════════════════════════════════════
   MediVault — IndexedDB Local Storage Wrapper
   All medical records are stored ONLY in the patient's browser.
   No data ever leaves the device unless explicitly shared.
   ═══════════════════════════════════════════════════════════════ */

const MediDB = {
    DB_NAME: 'MediVaultDB',
    DB_VERSION: 1,
    STORE_NAME: 'medical_records',

    _db: null,

    // ─── Open / Initialize Database ────────────────────────────
    async open() {
        if (this._db) return this._db;

        return new Promise((resolve, reject) => {
            const request = indexedDB.open(this.DB_NAME, this.DB_VERSION);

            request.onupgradeneeded = (event) => {
                const db = event.target.result;

                if (!db.objectStoreNames.contains(this.STORE_NAME)) {
                    const store = db.createObjectStore(this.STORE_NAME, {
                        keyPath: 'id'
                    });
                    store.createIndex('date', 'date', { unique: false });
                    store.createIndex('doctor_name', 'doctor_name', { unique: false });
                    store.createIndex('diagnosis', 'diagnosis', { unique: false });
                    store.createIndex('imported_at', 'imported_at', { unique: false });
                }
            };

            request.onsuccess = (event) => {
                this._db = event.target.result;
                resolve(this._db);
            };

            request.onerror = (event) => {
                console.error('IndexedDB error:', event.target.error);
                reject(event.target.error);
            };
        });
    },

    // ─── Add a medical record ──────────────────────────────────
    async addRecord(record) {
        const db = await this.open();

        // Ensure the record has required fields
        const doc = {
            id: record.id || App.generateId(),
            record_type: record.record_type || 'medical_record',
            patient_name: record.patient_name || '',
            diagnosis: record.diagnosis || '',
            symptoms: record.symptoms || '',
            medications: record.medications || [],
            blood_reports: record.blood_reports || {},
            scan_notes: record.scan_notes || '',
            observations: record.observations || '',
            checkup_title: record.checkup_title || '',
            checkup_summary: record.checkup_summary || '',
            checkup_analysis: record.checkup_analysis || '',
            checkup_recommendations: record.checkup_recommendations || '',
            checkup_followup: record.checkup_followup || '',
            checkup_blood_sugar: record.checkup_blood_sugar || '',
            vitals: record.vitals || {},
            doctor_name: record.doctor_name || '',
            doctor_id: record.doctor_id || '',
            date: record.date || new Date().toISOString().split('T')[0],
            imported_at: new Date().toISOString(),
            files: record.files || []
        };

        return new Promise((resolve, reject) => {
            const tx = db.transaction(this.STORE_NAME, 'readwrite');
            const store = tx.objectStore(this.STORE_NAME);
            const request = store.put(doc);

            request.onsuccess = () => resolve(doc);
            request.onerror = (event) => reject(event.target.error);
        });
    },

    // ─── Get a single record by ID ─────────────────────────────
    async getRecord(id) {
        const db = await this.open();

        return new Promise((resolve, reject) => {
            const tx = db.transaction(this.STORE_NAME, 'readonly');
            const store = tx.objectStore(this.STORE_NAME);
            const request = store.get(id);

            request.onsuccess = () => resolve(request.result || null);
            request.onerror = (event) => reject(event.target.error);
        });
    },

    // ─── Get all records (sorted by date descending) ───────────
    async getAllRecords() {
        const db = await this.open();

        return new Promise((resolve, reject) => {
            const tx = db.transaction(this.STORE_NAME, 'readonly');
            const store = tx.objectStore(this.STORE_NAME);
            const request = store.getAll();

            request.onsuccess = () => {
                const records = request.result || [];
                // Sort by date descending (newest first)
                records.sort((a, b) => {
                    const dateA = new Date(a.date || a.imported_at);
                    const dateB = new Date(b.date || b.imported_at);
                    return dateB - dateA;
                });
                resolve(records);
            };
            request.onerror = (event) => reject(event.target.error);
        });
    },

    // ─── Delete a record ───────────────────────────────────────
    async deleteRecord(id) {
        const db = await this.open();

        return new Promise((resolve, reject) => {
            const tx = db.transaction(this.STORE_NAME, 'readwrite');
            const store = tx.objectStore(this.STORE_NAME);
            const request = store.delete(id);

            request.onsuccess = () => resolve(true);
            request.onerror = (event) => reject(event.target.error);
        });
    },

    // ─── Update a record ───────────────────────────────────────
    async updateRecord(id, updates) {
        const existing = await this.getRecord(id);
        if (!existing) throw new Error('Record not found');

        const updated = { ...existing, ...updates };
        return await this.addRecord(updated); // put() will overwrite
    },

    // ─── Get record count ──────────────────────────────────────
    async getRecordCount() {
        const db = await this.open();

        return new Promise((resolve, reject) => {
            const tx = db.transaction(this.STORE_NAME, 'readonly');
            const store = tx.objectStore(this.STORE_NAME);
            const request = store.count();

            request.onsuccess = () => resolve(request.result);
            request.onerror = (event) => reject(event.target.error);
        });
    },

    // ─── Clear all records ─────────────────────────────────────
    async clearAll() {
        const db = await this.open();

        return new Promise((resolve, reject) => {
            const tx = db.transaction(this.STORE_NAME, 'readwrite');
            const store = tx.objectStore(this.STORE_NAME);
            const request = store.clear();

            request.onsuccess = () => resolve(true);
            request.onerror = (event) => reject(event.target.error);
        });
    }
};
