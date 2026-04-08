/* ═══════════════════════════════════════════════════════════════
   MediVault — Global App Utilities
   Auth management, fetch wrapper, toast notifications, navigation
   ═══════════════════════════════════════════════════════════════ */

const App = {
    // ─── Auth Token Management ─────────────────────────────────
    getToken() {
        return localStorage.getItem('medivault_token');
    },

    setToken(token) {
        localStorage.setItem('medivault_token', token);
    },

    removeToken() {
        localStorage.removeItem('medivault_token');
        localStorage.removeItem('medivault_user');
    },

    getUser() {
        const user = localStorage.getItem('medivault_user');
        return user ? JSON.parse(user) : null;
    },

    setUser(user) {
        localStorage.setItem('medivault_user', JSON.stringify(user));
    },

    isAuthenticated() {
        const token = this.getToken();
        if (!token) return false;
        try {
            const payload = JSON.parse(atob(token.split('.')[1]));
            return payload.exp * 1000 > Date.now();
        } catch {
            return false;
        }
    },

    getUserRole() {
        const user = this.getUser();
        return user ? user.role : null;
    },

    // ─── Authenticated Fetch Wrapper ───────────────────────────
    async api(url, options = {}) {
        const token = this.getToken();
        const headers = {
            'Content-Type': 'application/json',
            ...(options.headers || {})
        };
        if (token) {
            headers['Authorization'] = `Bearer ${token}`;
        }

        try {
            const response = await fetch(url, {
                ...options,
                headers
            });

            const data = await response.json();

            if (!response.ok) {
                if (response.status === 401) {
                    this.removeToken();
                    window.location.href = '/login';
                    return;
                }
                throw new Error(data.error || 'Something went wrong');
            }

            return data;
        } catch (error) {
            if (error.message === 'Failed to fetch') {
                Toast.show('Network error. Please check your connection.', 'error');
            }
            throw error;
        }
    },

    // ─── Logout ────────────────────────────────────────────────
    logout() {
        this.removeToken();
        window.location.href = '/login';
    },

    // ─── Auth Guard ────────────────────────────────────────────
    requireAuth(role = null) {
        if (!this.isAuthenticated()) {
            window.location.href = '/login';
            return false;
        }
        if (role && this.getUserRole() !== role) {
            window.location.href = this.getUserRole() === 'doctor' ? '/doctor/dashboard' : '/patient/dashboard';
            return false;
        }
        return true;
    },

    // ─── Redirect if authenticated ─────────────────────────────
    redirectIfAuth() {
        if (this.isAuthenticated()) {
            const role = this.getUserRole();
            window.location.href = role === 'doctor' ? '/doctor/dashboard' : '/patient/dashboard';
            return true;
        }
        return false;
    },

    // ─── Initialize Navbar ─────────────────────────────────────
    initNavbar() {
        const user = this.getUser();
        const navUser = document.getElementById('nav-user-name');
        if (navUser && user) {
            navUser.textContent = user.name;
        }

        // Logout buttons
        document.querySelectorAll('[data-logout]').forEach(btn => {
            btn.addEventListener('click', (e) => {
                e.preventDefault();
                this.logout();
            });
        });

        // Scroll effect
        window.addEventListener('scroll', () => {
            const navbar = document.querySelector('.navbar');
            if (navbar) {
                navbar.classList.toggle('scrolled', window.scrollY > 20);
            }
        });
    },

    // ─── Format Date ───────────────────────────────────────────
    formatDate(dateStr) {
        const d = new Date(dateStr);
        return d.toLocaleDateString('en-US', {
            year: 'numeric',
            month: 'long',
            day: 'numeric'
        });
    },

    formatDateTime(dateStr) {
        const d = new Date(dateStr);
        return d.toLocaleDateString('en-US', {
            year: 'numeric',
            month: 'short',
            day: 'numeric',
            hour: '2-digit',
            minute: '2-digit'
        });
    },

    // ─── Generate unique ID ────────────────────────────────────
    generateId() {
        return Date.now().toString(36) + Math.random().toString(36).substr(2, 9);
    }
};

// ─── Toast Notification System ─────────────────────────────────
const Toast = {
    container: null,

    init() {
        if (!this.container) {
            this.container = document.createElement('div');
            this.container.className = 'toast-container';
            document.body.appendChild(this.container);
        }
    },

    show(message, type = 'info', duration = 4000) {
        this.init();

        const icons = {
            success: '✓',
            error: '✕',
            warning: '⚠',
            info: 'ℹ'
        };

        const toast = document.createElement('div');
        toast.className = `toast ${type}`;
        toast.innerHTML = `<span>${icons[type] || 'ℹ'}</span><span>${message}</span>`;
        this.container.appendChild(toast);

        setTimeout(() => {
            toast.classList.add('removing');
            setTimeout(() => toast.remove(), 300);
        }, duration);
    }
};

// ─── DOM Ready Helper ──────────────────────────────────────────
function onReady(fn) {
    if (document.readyState !== 'loading') {
        fn();
    } else {
        document.addEventListener('DOMContentLoaded', fn);
    }
}
