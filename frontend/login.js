const LOGIN_URL = 'http://localhost:8081/api/auth/login';

const loginForm = document.getElementById('loginForm');
const loginButton = document.getElementById('loginButton');
const loginMessage = document.getElementById('loginMessage');

function showLoginError(message) {
    loginMessage.textContent = message;
    loginMessage.classList.remove('d-none');
}

loginForm.addEventListener('submit', async event => {
    event.preventDefault();
    loginMessage.classList.add('d-none');
    loginButton.disabled = true;

    const loginData = {
        username: document.getElementById('username').value.trim(),
        password: document.getElementById('password').value
    };

    try {
        const response = await fetch(LOGIN_URL, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify(loginData)
        });

        if (response.status === 401) {
            throw new Error('Username atau password salah.');
        }
        if (!response.ok) {
            throw new Error(`Login gagal (HTTP ${response.status}).`);
        }

        const data = await response.json();
        // simpan token JWT ke localStorage
        localStorage.setItem('jwtToken', data.token);
        window.location.href = 'index.html';
    } catch (error) {
        showLoginError(error.message === 'Failed to fetch'
            ? 'Tidak dapat terhubung ke server.'
            : error.message);
    } finally {
        loginButton.disabled = false;
    }
});
