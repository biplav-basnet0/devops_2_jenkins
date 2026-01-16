// This is the service worker for the extension.
// It handles communication between the popup and content script,
// and makes API calls to the Gemini model.

// Determine the correct browser API namespace (chrome or browser)
const browserApi = typeof browser !== 'undefined' ? browser : chrome;

// Gemini API Key (leave empty, Canvas will provide it at runtime)
const API_KEY = "AIzaSyC7QHNJuiNZ2tYB4QaodhU0irYF2dJ7Dzg";
const API_URL = `https://generativelanguage.googleapis.com/v1beta/models/gemini-2.0-flash:generateContent?key=${API_KEY}`;

// Function to call the Gemini API
async function callGeminiAPI(payload) {
    try {
        const response = await fetch(API_URL, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify(payload)
        });

        if (!response.ok) {
            const errorData = await response.json();
            console.error('Gemini API Error:', errorData);
            return { success: false, error: `API error: ${errorData.error.message || response.statusText}` };
        }

        const result = await response.json();

        if (result.candidates && result.candidates.length > 0 &&
            result.candidates[0].content && result.candidates[0].content.parts &&
            result.candidates[0].content.parts.length > 0) {
            const text = result.candidates[0].content.parts[0].text;
            return { success: true, answer: text };
        } else {
            console.error('Unexpected Gemini API response structure:', result);
            return { success: false, error: 'Unexpected AI response format.' };
        }
    } catch (error) {
        console.error('Error calling Gemini API:', error);
        return { success: false, error: `Network or API call failed: ${error.message}` };
    }
}

// Function to handle the screenshot capture and AI processing
async function handleScreenshotSolve(customPrompt, fromShortcut = false) {
    try {
        const tabs = await browserApi.tabs.query({ active: true, currentWindow: true });
        if (tabs.length === 0) {
            browserApi.runtime.sendMessage({ type: 'aiResponse', success: false, error: 'No active tab for screenshot.' });
            return;
        }

        const imageData = await browserApi.tabs.captureVisibleTab(tabs[0].windowId, { format: 'png' });
        const base64ImageData = imageData.split(',')[1];

        // Construct the prompt, incorporating the custom prompt if provided
        let finalPrompt = "Analyze this image. If it contains a multiple-choice question (MCQ), identify the question and the correct answer. If it contains a subjective question, provide a concise and accurate answer based on the image content. If the image contains general text, summarize it or answer any implied questions.";
        if (customPrompt) {
            finalPrompt = `${customPrompt}\n\n${finalPrompt}`;
        }

        const payload = {
            contents: [
                {
                    role: "user",
                    parts: [
                        { text: finalPrompt },
                        {
                            inlineData: {
                                mimeType: "image/png",
                                data: base64ImageData
                            }
                        }
                    ]
                }
            ]
        };

        const aiResponse = await callGeminiAPI(payload);
        console.log("AI response:", aiResponse);
        browserApi.runtime.sendMessage({ type: 'aiResponse', ...aiResponse }).catch(() => {});

        // If triggered by shortcut and answer is available, open answer popup
        if (fromShortcut) {
            openAnswerPopup(aiResponse.answer || "", aiResponse.error || "");
        }

    } catch (error) {
        console.error('Error in handleScreenshotSolve:', error);
        browserApi.runtime.sendMessage({ type: 'aiResponse', success: false, error: `Failed to process screenshot: ${error.message}` });
    }
}


// Listener for messages from the popup
browserApi.runtime.onMessage.addListener((request, sender, sendResponse) => {
    if (request.type === 'solveText') {
        // Construct the prompt, incorporating the custom prompt if provided
        let finalPrompt = `Solve the following question. If it's a Multiple Choice Question (MCQ), provide the correct option and a brief explanation. If it's a subjective question, provide a concise and accurate answer.\n\nQuestion: ${request.question}`;
        if (request.customPrompt) {
            finalPrompt = `${request.customPrompt}\n\n${finalPrompt}`;
        }

        const payload = {
            contents: [{ role: "user", parts: [{ text: finalPrompt }] }]
        };

        callGeminiAPI(payload)
            .then(sendResponse)
            .catch(error => sendResponse({ success: false, error: `Internal error: ${error.message}` }));

        return true;
    }

    if (request.type === 'captureScreenshot') {
        handleScreenshotSolve(request.customPrompt); // Pass custom prompt to screenshot handler
        sendResponse({ success: true });
        return true;
    }
});

// Listener for keyboard commands
browserApi.commands.onCommand.addListener((command) => {
    console.log("Shortcut triggered:", command);
    if (command === "capture_and_solve") {
        browserApi.storage.local.get(['ghostModeEnabled', 'customPrompt'], (result) => {
            const customPrompt = result.customPrompt || '';
            handleScreenshotSolve(customPrompt, true); // Pass a flag to indicate shortcut-triggered
        });
    }
});

// Helper to open answer.html popup with the answer
function openAnswerPopup(answer, error) {
    const width = 400;
    const height = 200;
    let displayText = answer || '';
    if (error && (!answer || answer.trim() === '')) {
        displayText = `Error: ${error}`;
    }
    const url = browserApi.runtime.getURL(`answer.html?answer=${encodeURIComponent(displayText)}`);
    console.log("Opening answer popup with URL:", url);
    if (!displayText || displayText.trim() === "") {
        browserApi.notifications.create({
            type: 'basic',
            iconUrl: browserApi.runtime.getURL('icons/icon128.png'),
            title: 'AI Question Solver',
            message: 'No answer was returned by the AI.'
        });
        return;
    }
    browserApi.windows.create({
        url: url,
        type: 'popup',
        width: width,
        height: height,
        focused: true
    }, (win) => {
        if (browserApi.runtime.lastError) {
            console.error("Failed to open popup:", browserApi.runtime.lastError);
            browserApi.notifications.create({
                type: 'basic',
                iconUrl: browserApi.runtime.getURL('icons/icon128.png'),
                title: 'AI Question Solver',
                message: 'Failed to open answer popup.'
            });
        }
    });
}