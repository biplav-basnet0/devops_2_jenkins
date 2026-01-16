document.addEventListener('DOMContentLoaded', () => {
    const browserApi = typeof browser !== 'undefined' ? browser : chrome;

    const questionInput = document.getElementById('questionInput');
    const customPromptInput = document.getElementById('customPromptInput'); // New element
    const solveTextBtn = document.getElementById('solveTextBtn');
    const screenshotBtn = document.getElementById('screenshotBtn');
    const clearBtn = document.getElementById('clearBtn');
    const responseContainer = document.getElementById('responseContainer');
    const loadingIndicator = document.getElementById('loadingIndicator');
    const errorMessage = document.getElementById('errorMessage');
    const ghostModeToggle = document.getElementById('ghostModeToggle');
    const body = document.body;

    // --- Ghost Mode Logic ---
    let ghostModeEnabled = false;

    // Load ghost mode state and custom prompt from storage
    browserApi.storage.local.get(['ghostModeEnabled', 'customPrompt'], (result) => {
        ghostModeEnabled = result.ghostModeEnabled || false;
        ghostModeToggle.checked = ghostModeEnabled;
        if (ghostModeEnabled) {
            body.classList.add('ghost-mode');
        }

        // Load custom prompt
        customPromptInput.value = result.customPrompt || '';
    });

    // Toggle ghost mode
    ghostModeToggle.addEventListener('change', () => {
        ghostModeEnabled = ghostModeToggle.checked;
        if (ghostModeEnabled) {
            body.classList.add('ghost-mode');
        } else {
            body.classList.remove('ghost-mode');
        }
        browserApi.storage.local.set({ ghostModeEnabled: ghostModeEnabled });
    });

    // Save custom prompt on input change
    customPromptInput.addEventListener('input', () => {
        browserApi.storage.local.set({ customPrompt: customPromptInput.value.trim() });
    });

    // --- UI State Management ---
    function showLoading() {
        loadingIndicator.style.display = 'block';
        responseContainer.textContent = '';
        errorMessage.textContent = '';
    }

    function hideLoading() {
        loadingIndicator.style.display = 'none';
    }

    function displayResponse(text) {
        responseContainer.textContent = text;
        if (ghostModeEnabled) {
            setTimeout(() => {
                clearContent();
                window.close();
            }, 1000);
        }
    }

    function displayError(message) {
        errorMessage.textContent = message;
        if (ghostModeEnabled) {
             setTimeout(() => {
                errorMessage.textContent = '';
            }, 3000);
        }
    }

    function clearContent() {
        questionInput.value = '';
        responseContainer.textContent = '';
        errorMessage.textContent = '';
        // Do NOT clear customPromptInput here, as it's meant to persist
    }

    // --- Event Listeners ---
    solveTextBtn.addEventListener('click', () => {
        const question = questionInput.value.trim();
        if (!question) {
            displayError('Please enter a question or capture a screenshot.');
            return;
        }

        showLoading();
        // Send custom prompt along with the question
        browserApi.runtime.sendMessage({
            type: 'solveText',
            question: question,
            customPrompt: customPromptInput.value.trim() // Send custom prompt
        }, (response) => {
            hideLoading();
            if (response.success) {
                displayResponse(response.answer);
            } else {
                displayError(response.error || 'An unknown error occurred.');
            }
        });
    });

    screenshotBtn.addEventListener('click', () => {
        showLoading();
        // Send custom prompt along with the screenshot request
        browserApi.runtime.sendMessage({
            type: 'captureScreenshot',
            customPrompt: customPromptInput.value.trim() // Send custom prompt
        }, (response) => {
            if (response.success) {
                // Background script will send aiResponse message
            } else {
                hideLoading();
                displayError(response.error || 'Failed to initiate screenshot.');
            }
        });
    });

    clearBtn.addEventListener('click', clearContent);

    // Listen for messages from the background script (e.g., AI response)
    browserApi.runtime.onMessage.addListener((request, sender, sendResponse) => {
        if (request.type === 'aiResponse') {
            hideLoading();
            if (request.success) {
                displayResponse(request.answer);
            } else {
                displayError(request.error || 'An unknown error occurred during AI processing.');
            }
            sendResponse({ status: 'received' });
        }
    });

    // --- Auto-clear on Popup Close (if not already handled by auto-close after response) ---
    // This listener helps clear content if popup is manually closed (e.g., by clicking outside)
    // Note: window.onblur or visibilitychange events are less reliable for extension popups
    // as they may fire for reasons other than actual close.
    // The auto-close after response in ghost mode is the primary method.
    // This is more for a "clean state" on next open if user manually closes.
    const resetOnNextOpen = () => {
        browserApi.storage.local.get(['lastUsedTime'], (result) => {
            const now = Date.now();
            if (result.lastUsedTime && (now - result.lastUsedTime) > 5000) { // If closed for more than 5s
                clearContent();
            }
            browserApi.storage.local.set({ lastUsedTime: now });
        });
    };

    // This is problematic for auto-close behavior in ghost mode as it conflicts.
    // For extreme stealth with auto-close, the explicit window.close() is better.
    // For manual closes, relying on content being cleared by "Clear" button or next interaction.
    // Keeping this commented out as window.close() is more effective for stealth.
    // window.addEventListener('unload', resetOnNextOpen);
});