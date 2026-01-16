// Get answer from query string
function getQueryParam(name) {
    const url = new URL(window.location.href);
    return url.searchParams.get(name) || '';
}
const answer = getQueryParam('answer');
const answerBox = document.getElementById('answerBox');
console.log("Answer received:", answer);
if (answer && answer.trim() !== "") {
    answerBox.textContent = answer;
} else {
    answerBox.textContent = 'No answer was returned by the AI.';
}

document.getElementById('copyBtn').onclick = function() {
    navigator.clipboard.writeText(answer).then(() => {
        document.getElementById('copiedMsg').style.display = 'block';
        setTimeout(() => {
            document.getElementById('copiedMsg').style.display = 'none';
        }, 1200);
    });
};

// Focus the window to ensure keyboard events are received
window.focus();
document.body.focus();

// Remove the Escape key event listener so the popup does not close on Esc. 