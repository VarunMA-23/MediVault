onReady(() => {
    if (!App.requireAuth('patient')) return;
    App.initNavbar();
    initAppointmentPage();
});

function initAppointmentPage() {
    const state = {
        doctors: [],
        filteredDoctors: [],
        selectedDoctor: null,
        userLat: null,
        userLng: null,
        myToken: null,
        clinicGeoCache: {}
    };

    const els = {
        navButtons: document.querySelectorAll('.mq-nav-btn'),
        views: document.querySelectorAll('.mq-view'),
        joinForm: document.getElementById('mq-join-form'),
        doctorSearch: document.getElementById('mq-doctor-search'),
        doctorSelect: document.getElementById('mq-doctor-select'),
        doctorHelp: document.getElementById('mq-doctor-help'),
        patientName: document.getElementById('mq-patient-name'),
        appointmentReason: document.getElementById('mq-appointment-reason'),
        locateBtn: document.getElementById('mq-btn-locate'),
        locText: document.getElementById('mq-loc-text'),
        locMeta: document.getElementById('mq-location-meta'),
        submitBtn: document.getElementById('mq-btn-submit'),
        clinicName: document.getElementById('mq-clinic-name'),
        clinicAddress: document.getElementById('mq-clinic-address'),
        queueDoctorName: document.getElementById('mq-queue-doctor-name'),
        tokenResult: document.getElementById('mq-token-result'),
        resultTokenNum: document.getElementById('mq-result-token-num'),
        resPosition: document.getElementById('mq-res-position'),
        resWait: document.getElementById('mq-res-wait'),
        resDist: document.getElementById('mq-res-dist'),
        resTime: document.getElementById('mq-res-time'),
        leaveAdvice: document.getElementById('mq-leave-advice'),
        trackMyTokenBtn: document.getElementById('mq-btn-track-my-token'),
        newTokenBtn: document.getElementById('mq-btn-new-token'),
        liveCount: document.getElementById('mq-live-count'),
        liveTotal: document.getElementById('mq-live-total'),
        liveAvgWait: document.getElementById('mq-live-avg-wait'),
        queueTbody: document.getElementById('mq-queue-tbody'),
        trackBtn: document.getElementById('mq-btn-track'),
        trackInput: document.getElementById('mq-track-token-input'),
        trackResult: document.getElementById('mq-track-result'),
        trackTokenBadge: document.getElementById('mq-track-token-badge'),
        trackName: document.getElementById('mq-track-name'),
        trackReason: document.getElementById('mq-track-reason'),
        trackWait: document.getElementById('mq-track-wait'),
        trackPos: document.getElementById('mq-track-pos'),
        trackDist: document.getElementById('mq-track-dist'),
        trackLeave: document.getElementById('mq-track-leave'),
        trackTime: document.getElementById('mq-track-time'),
        trackStatus: document.getElementById('mq-track-status-chip')
    };

    function showToast(message, type = 'info') {
        if (window.Toast && typeof window.Toast.show === 'function') {
            window.Toast.show(message, type);
            return;
        }
        console[type === 'error' ? 'error' : 'log'](message);
    }

    function formatTime(isoString) {
        return new Date(isoString).toLocaleTimeString('en-IN', {
            hour: '2-digit',
            minute: '2-digit',
            hour12: true
        });
    }

    function escapeHtml(value) {
        return String(value)
            .replace(/&/g, '&amp;')
            .replace(/</g, '&lt;')
            .replace(/>/g, '&gt;')
            .replace(/"/g, '&quot;')
            .replace(/'/g, '&#39;');
    }

    function normalizeStatus(status) {
        return status === 'in_progress' ? 'in-progress' : status;
    }

    function formatClock(date) {
        return date.toLocaleTimeString('en-IN', {
            hour: '2-digit',
            minute: '2-digit',
            hour12: true
        });
    }

    function haversineKm(lat1, lon1, lat2, lon2) {
        const toRad = (value) => (value * Math.PI) / 180;
        const earthRadiusKm = 6371;
        const dLat = toRad(lat2 - lat1);
        const dLon = toRad(lon2 - lon1);
        const a =
            Math.sin(dLat / 2) * Math.sin(dLat / 2) +
            Math.cos(toRad(lat1)) * Math.cos(toRad(lat2)) *
            Math.sin(dLon / 2) * Math.sin(dLon / 2);
        const c = 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
        return earthRadiusKm * c;
    }

    async function geocodeClinicAddress(address) {
        const normalized = (address || '').trim();
        if (!normalized) return null;

        if (state.clinicGeoCache[normalized]) {
            return state.clinicGeoCache[normalized];
        }

        try {
            const response = await fetch(
                `https://nominatim.openstreetmap.org/search?format=jsonv2&limit=1&q=${encodeURIComponent(normalized)}`,
                {
                    headers: {
                        'Accept': 'application/json'
                    }
                }
            );

            if (!response.ok) {
                return null;
            }

            const results = await response.json();
            if (!Array.isArray(results) || !results.length) {
                return null;
            }

            const match = {
                lat: parseFloat(results[0].lat),
                lng: parseFloat(results[0].lon)
            };
            state.clinicGeoCache[normalized] = match;
            return match;
        } catch (_error) {
            return null;
        }
    }

    async function getLeaveRecommendation(appointment) {
        if (!appointment) {
            return 'Leave guidance unavailable.';
        }

        const waitMinutes = Number(appointment.wait_minutes || 0);
        const address = appointment.doctor_clinic_address || (state.selectedDoctor && state.selectedDoctor.clinic_address) || '';

        if (typeof state.userLat !== 'number' || typeof state.userLng !== 'number') {
            if (waitMinutes <= 0) {
                return 'Your turn is close. Leave now if you can.';
            }
            return `Estimated wait is ${waitMinutes} min. Capture your location for a smarter departure recommendation.`;
        }

        const clinicGeo = await geocodeClinicAddress(address);
        if (!clinicGeo) {
            if (waitMinutes <= 5) {
                return 'Your queue position is near the front. Leave now.';
            }
            return `Estimated wait is ${waitMinutes} min. We could not map the clinic address, so leave a bit early to stay on time.`;
        }

        const distanceKm = haversineKm(state.userLat, state.userLng, clinicGeo.lat, clinicGeo.lng);
        const travelMinutes = Math.max(8, Math.round((distanceKm / 25) * 60 * 1.25));
        const arrivalBufferMinutes = 5;
        const leaveInMinutes = Math.max(waitMinutes - travelMinutes - arrivalBufferMinutes, 0);
        const leaveAt = new Date(Date.now() + leaveInMinutes * 60000);

        if (leaveInMinutes <= 0) {
            return `Leave now. Travel is about ${travelMinutes} min for roughly ${distanceKm.toFixed(1)} km, and your queue wait is ${waitMinutes} min.`;
        }

        return `Leave in about ${leaveInMinutes} min, around ${formatClock(leaveAt)}. Estimated travel is ${travelMinutes} min for roughly ${distanceKm.toFixed(1)} km.`;
    }

    function setActiveView(view) {
        els.navButtons.forEach((button) => {
            const active = button.dataset.view === view;
            button.classList.toggle('active', active);
            button.classList.toggle('btn-primary', active);
            button.classList.toggle('btn-secondary', !active);
        });

        els.views.forEach((section) => {
            section.classList.toggle('active', section.id === `mq-view-${view}`);
        });

        if (view === 'live') {
            renderLiveQueue();
        }
    }

    function updateSubmitState() {
        els.submitBtn.disabled = !(els.patientName.value.trim() && state.selectedDoctor);
    }

    function renderDoctorOptions(doctors) {
        els.doctorSelect.innerHTML = '';

        const placeholder = document.createElement('option');
        placeholder.value = '';
        placeholder.textContent = doctors.length ? 'Select a doctor' : 'No doctors found';
        els.doctorSelect.appendChild(placeholder);

        if (!doctors.length) {
            els.doctorHelp.textContent = 'No doctors match your search.';
            return;
        }

        doctors.forEach((doctor) => {
            const option = document.createElement('option');
            option.value = doctor.id;
            option.textContent = `${doctor.name}${doctor.clinic_address ? ` - ${doctor.clinic_address}` : ''}`;
            els.doctorSelect.appendChild(option);
        });

        if (state.selectedDoctor && doctors.some((doctor) => doctor.id === state.selectedDoctor.id)) {
            els.doctorSelect.value = state.selectedDoctor.id;
        }

        els.doctorHelp.textContent = `${doctors.length} doctor${doctors.length === 1 ? '' : 's'} available.`;
    }

    function updateDoctorSummary() {
        if (!state.selectedDoctor) {
            els.clinicName.textContent = 'Select a doctor';
            els.clinicAddress.textContent = 'Choose a doctor from the search and dropdown to load clinic-specific token details.';
            els.queueDoctorName.textContent = 'Select a doctor to view the live queue.';
            return;
        }

        els.clinicName.textContent = state.selectedDoctor.name;
        els.clinicAddress.textContent = state.selectedDoctor.clinic_address || 'Clinic address not provided.';
        els.queueDoctorName.textContent = `Queue for ${state.selectedDoctor.name}`;
    }

    function clearSelection() {
        state.selectedDoctor = null;
        els.doctorSelect.value = '';
        updateDoctorSummary();
        updateSubmitState();
    }

    function selectDoctorById(doctorId) {
        const doctor = state.doctors.find((item) => item.id === doctorId) || null;
        state.selectedDoctor = doctor;

        if (!doctor) {
            clearSelection();
            return;
        }

        els.doctorSearch.value = doctor.name;
        els.doctorSelect.value = doctor.id;
        updateDoctorSummary();
        updateSubmitState();
        renderLiveQueue();
    }

    function filterDoctors() {
        const term = els.doctorSearch.value.trim().toLowerCase();
        state.filteredDoctors = state.doctors.filter((doctor) => {
            if (!term) return true;
            return (
                doctor.name.toLowerCase().includes(term) ||
                doctor.email.toLowerCase().includes(term) ||
                (doctor.clinic_address || '').toLowerCase().includes(term)
            );
        });

        renderDoctorOptions(state.filteredDoctors);

        if (!state.filteredDoctors.some((doctor) => state.selectedDoctor && doctor.id === state.selectedDoctor.id)) {
            clearSelection();
        }
    }

    async function loadDoctors() {
        try {
            const data = await App.api('/api/doctors');
            state.doctors = data.doctors || [];
            state.filteredDoctors = [...state.doctors];
            renderDoctorOptions(state.filteredDoctors);
            updateDoctorSummary();
        } catch (error) {
            els.doctorHelp.textContent = 'Unable to load doctors right now.';
            showToast(error.message || 'Failed to load doctors', 'error');
        }
    }

    async function renderTokenResult(appointment) {
        els.tokenResult.classList.remove('mq-hidden');
        els.resultTokenNum.textContent = `#${appointment.token_number}`;
        els.resPosition.textContent = appointment.position ? `#${appointment.position}` : '-';
        els.resWait.textContent = `${appointment.wait_minutes} min`;
        els.resDist.textContent = appointment.doctor_name;
        els.resTime.textContent = formatTime(appointment.created_at);
        els.leaveAdvice.innerHTML = `<strong>Departure tip:</strong> ${escapeHtml(await getLeaveRecommendation(appointment))}`;
    }

    async function renderLiveQueue() {
        if (!state.selectedDoctor) {
            els.liveCount.textContent = 'Select doctor';
            els.liveTotal.textContent = '0';
            els.liveAvgWait.textContent = '0';
            els.queueTbody.innerHTML = '<tr><td colspan="8" class="appointment-empty">Select a doctor to view the live queue.</td></tr>';
            return;
        }

        try {
            const data = await App.api(`/api/appointments/queue?doctor_id=${encodeURIComponent(state.selectedDoctor.id)}`);
            const queue = data.queue || [];
            const waiting = queue.filter((item) => item.status === 'waiting');
            const avgWait = waiting.length
                ? Math.round(waiting.reduce((sum, item) => sum + item.wait_minutes, 0) / waiting.length)
                : 0;

            els.liveCount.textContent = `${waiting.length} waiting`;
            els.liveTotal.textContent = waiting.length;
            els.liveAvgWait.textContent = avgWait;

            if (!queue.length) {
                els.queueTbody.innerHTML = '<tr><td colspan="8" class="appointment-empty">No active tokens for this doctor yet.</td></tr>';
                return;
            }

            els.queueTbody.innerHTML = queue.map((item) => `
                <tr>
                    <td>#${item.token_number}</td>
                    <td>${escapeHtml(item.patient_name)}</td>
                    <td>${escapeHtml(item.reason || '-')}</td>
                    <td><span class="mq-status-chip ${normalizeStatus(item.status)}">${item.status.replace('_', ' ')}</span></td>
                    <td>${item.position ? `#${item.position}` : '-'}</td>
                    <td>${item.wait_minutes} min</td>
                    <td>${escapeHtml(item.doctor_clinic_address || 'Clinic address not available')}</td>
                    <td>${formatTime(item.created_at)}</td>
                </tr>
            `).join('');
        } catch (error) {
            els.queueTbody.innerHTML = '<tr><td colspan="8" class="appointment-empty">Unable to load queue for this doctor.</td></tr>';
            showToast(error.message || 'Failed to load queue', 'error');
        }
    }

    async function trackToken(tokenNumber) {
        if (!state.selectedDoctor) {
            showToast('Select a doctor before tracking a token.', 'warning');
            return;
        }

        try {
            const data = await App.api(`/api/appointments/token/${tokenNumber}?doctor_id=${encodeURIComponent(state.selectedDoctor.id)}`);
            const appointment = data.appointment;

            els.trackResult.classList.remove('mq-hidden');
            els.trackTokenBadge.textContent = `#${appointment.token_number}`;
            els.trackName.textContent = `${appointment.patient_name} with ${appointment.doctor_name}`;
            els.trackReason.textContent = appointment.reason || '-';
            els.trackWait.textContent = `${appointment.wait_minutes} min`;
            els.trackPos.textContent = appointment.position ? `#${appointment.position}` : '-';
            els.trackDist.textContent = appointment.doctor_clinic_address || 'Clinic address not available';
            els.trackLeave.textContent = await getLeaveRecommendation(appointment);
            els.trackTime.textContent = formatTime(appointment.created_at);
            els.trackStatus.className = `appointment-status ${normalizeStatus(appointment.status)}`;
            els.trackStatus.textContent = appointment.status.replace('_', ' ');
        } catch (error) {
            els.trackResult.classList.add('mq-hidden');
            showToast(error.message || 'Token not found for this doctor', 'error');
        }
    }

    function resetJoinForm() {
        els.joinForm.reset();
        state.userLat = null;
        state.userLng = null;
        state.myToken = null;
        state.filteredDoctors = [...state.doctors];
        els.locText.textContent = 'Not yet captured';
        els.locMeta.textContent = '';
        els.locateBtn.textContent = 'Locate Me';
        els.locateBtn.disabled = false;
        els.tokenResult.classList.add('mq-hidden');
        els.leaveAdvice.textContent = 'Leave-time guidance will appear here once your token is created.';
        renderDoctorOptions(state.filteredDoctors);
        clearSelection();
    }

    els.navButtons.forEach((button) => {
        button.addEventListener('click', () => setActiveView(button.dataset.view));
    });

    els.doctorSearch.addEventListener('input', filterDoctors);
    els.doctorSelect.addEventListener('change', (event) => selectDoctorById(event.target.value));
    els.patientName.addEventListener('input', updateSubmitState);

    els.locateBtn.addEventListener('click', () => {
        if (!navigator.geolocation) {
            showToast('Geolocation is not supported on this device.', 'error');
            return;
        }

        els.locateBtn.textContent = 'Locating...';
        els.locateBtn.disabled = true;

        navigator.geolocation.getCurrentPosition(
            (position) => {
                state.userLat = position.coords.latitude;
                state.userLng = position.coords.longitude;
                els.locText.textContent = `${state.userLat.toFixed(5)}, ${state.userLng.toFixed(5)}`;
                els.locMeta.textContent = `Accuracy: +/- ${Math.round(position.coords.accuracy)} m`;
                els.locateBtn.textContent = 'Located';
                els.locateBtn.disabled = false;
            },
            (error) => {
                els.locateBtn.textContent = 'Retry';
                els.locateBtn.disabled = false;
                showToast(error.message || 'Could not capture your location', 'error');
            },
            { enableHighAccuracy: true, timeout: 10000 }
        );
    });

    els.joinForm.addEventListener('submit', async (event) => {
        event.preventDefault();

        if (!state.selectedDoctor) {
            showToast('Select a doctor before generating a token.', 'warning');
            return;
        }

        try {
            const data = await App.api('/api/appointments/token', {
                method: 'POST',
                body: JSON.stringify({
                    doctor_id: state.selectedDoctor.id,
                    patient_name: els.patientName.value.trim(),
                    reason: els.appointmentReason.value.trim(),
                    lat: state.userLat,
                    lng: state.userLng
                })
            });

            state.myToken = {
                doctorId: state.selectedDoctor.id,
                tokenNumber: data.appointment.token_number
            };

            await renderTokenResult(data.appointment);
            await renderLiveQueue();
            showToast(`Token #${data.appointment.token_number} generated for ${state.selectedDoctor.name}`, 'success');
        } catch (error) {
            showToast(error.message || 'Failed to generate token', 'error');
        }
    });

    els.trackBtn.addEventListener('click', () => {
        const tokenNumber = Number.parseInt(els.trackInput.value, 10);
        if (!tokenNumber) {
            showToast('Enter a valid token number.', 'warning');
            return;
        }
        trackToken(tokenNumber);
    });

    els.trackInput.addEventListener('keydown', (event) => {
        if (event.key === 'Enter') {
            event.preventDefault();
            els.trackBtn.click();
        }
    });

    els.trackMyTokenBtn.addEventListener('click', () => {
        if (!state.myToken) {
            showToast('Generate a token first.', 'warning');
            return;
        }

        if (!state.selectedDoctor || state.selectedDoctor.id !== state.myToken.doctorId) {
            selectDoctorById(state.myToken.doctorId);
        }

        els.trackInput.value = state.myToken.tokenNumber;
        setActiveView('track');
        trackToken(state.myToken.tokenNumber);
    });

    els.newTokenBtn.addEventListener('click', resetJoinForm);

    loadDoctors();
    renderLiveQueue();
}
