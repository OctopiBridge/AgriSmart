// Smart Agriculture & Precision Farming Management System - Login Script

document.addEventListener('DOMContentLoaded', function() {
    const loginForm = document.getElementById('loginForm');
    const registerForm = document.getElementById('registerForm');
    const loginToggle = document.getElementById('loginToggle');
    const registerToggle = document.getElementById('registerToggle');
    const showRegisterLink = document.getElementById('showRegisterLink');
    const showLoginLink = document.getElementById('showLoginLink');
    const feedbackMessage = document.getElementById('feedbackMessage');
    const API_BASE_URL = (window.AGRISMART_CONFIG && window.AGRISMART_CONFIG.API_BASE_URL) || '';
    
    // Show feedback message
    function showFeedback(message, isSuccess = false) {
        feedbackMessage.textContent = message;
        feedbackMessage.className = 'feedback-message show ' + (isSuccess ? 'success' : 'error');
        setTimeout(() => {
            feedbackMessage.className = 'feedback-message';
        }, 4000);
    }
    
    // Toggle to registration view
    function showRegisterView() {
        loginForm.classList.remove('active');
        loginForm.classList.add('inactive');
        registerForm.classList.remove('inactive');
        registerForm.classList.add('active');
        loginToggle.classList.add('hidden');
        registerToggle.classList.remove('hidden');
    }
    
    // Toggle to login view
    function showLoginView() {
        loginForm.classList.remove('inactive');
        loginForm.classList.add('active');
        registerForm.classList.remove('active');
        registerForm.classList.add('inactive');
        registerToggle.classList.add('hidden');
        loginToggle.classList.remove('hidden');
    }
    
    // Handle login form submission
    loginForm.addEventListener('submit', async function(e) {
        e.preventDefault();
        
        const username = document.getElementById('username').value.trim();
        const password = document.getElementById('password').value.trim();
        
        if (!username || !password) {
            showFeedback('Please fill in all fields', false);
            return;
        }
        
        try {
            const response = await fetch(API_BASE_URL + '/api/login', {
                method: 'POST',
                headers: {
                    'Content-Type': 'application/json'
                },
                body: JSON.stringify({ username, password })
            });
            
            const data = await response.json();
            
            if (data.success) {
                localStorage.setItem('user', JSON.stringify(data.user));
                window.location.href = 'dashboard.html';
            } else {
                showFeedback(data.error || 'Login failed', false);
            }
        } catch (error) {
            console.error('Login error:', error);
            showFeedback('Network error. Please try again.', false);
        }
    });
    
    // Handle registration form submission
    registerForm.addEventListener('submit', async function(e) {
        e.preventDefault();
        
        const username = document.getElementById('regUsername').value.trim();
        const email = document.getElementById('regEmail').value.trim();
        const password = document.getElementById('regPassword').value.trim();
        const confirmPassword = document.getElementById('regConfirmPassword').value.trim();
        
        if (!username || !email || !password || !confirmPassword) {
            showFeedback('Please fill in all fields', false);
            return;
        }
        
        if (password !== confirmPassword) {
            showFeedback('Passwords do not match', false);
            return;
        }
        
        try {
            const response = await fetch(API_BASE_URL + '/api/register', {
                method: 'POST',
                headers: {
                    'Content-Type': 'application/json'
                },
                body: JSON.stringify({ username, password, email })
            });
            
            const data = await response.json();
            
            if (data.success) {
                showFeedback('Registration successful! Switching to login view.', true);
                setTimeout(() => {
                    showLoginView();
                    // Clear registration form
                    registerForm.reset();
                }, 1500);
            } else {
                showFeedback(data.error || 'Registration failed', false);
            }
        } catch (error) {
            console.error('Registration error:', error);
            showFeedback('Network error. Please try again.', false);
        }
    });
    
    // Toggle links
    showRegisterLink.addEventListener('click', function(e) {
        e.preventDefault();
        showRegisterView();
    });
    
    showLoginLink.addEventListener('click', function(e) {
        e.preventDefault();
        showLoginView();
    });
});