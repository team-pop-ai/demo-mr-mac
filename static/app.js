let uploadedFile = null;

// DOM Elements
const uploadArea = document.getElementById('uploadArea');
const fileInput = document.getElementById('fileInput');
const previewArea = document.getElementById('previewArea');
const previewImage = document.getElementById('previewImage');
const removeImageBtn = document.getElementById('removeImage');
const conversationTextarea = document.getElementById('conversation');
const analyzeBtn = document.getElementById('analyzeBtn');
const categorizeBtn = document.getElementById('categorizeBtn');
const guidanceContent = document.getElementById('guidanceContent');
const statusIndicator = document.getElementById('statusIndicator');

// File upload handling
uploadArea.addEventListener('click', () => fileInput.click());
uploadArea.addEventListener('dragover', handleDragOver);
uploadArea.addEventListener('dragleave', handleDragLeave);
uploadArea.addEventListener('drop', handleDrop);
fileInput.addEventListener('change', handleFileSelect);
removeImageBtn.addEventListener('click', clearUploadedFile);

// Button handlers
analyzeBtn.addEventListener('click', analyzeSupportCall);
categorizeBtn.addEventListener('click', categorizeIssue);

// Quick procedure buttons
document.querySelectorAll('.procedure-btn').forEach(btn => {
    btn.addEventListener('click', (e) => {
        const type = e.target.dataset.type;
        showQuickProcedure(type);
    });
});

// Auto-expanding textarea
conversationTextarea.addEventListener('input', function() {
    this.style.height = 'auto';
    this.style.height = Math.min(this.scrollHeight, 300) + 'px';
});

function handleDragOver(e) {
    e.preventDefault();
    uploadArea.classList.add('dragover');
}

function handleDragLeave(e) {
    e.preventDefault();
    uploadArea.classList.remove('dragover');
}

function handleDrop(e) {
    e.preventDefault();
    uploadArea.classList.remove('dragover');
    const files = e.dataTransfer.files;
    if (files.length > 0) {
        processFile(files[0]);
    }
}

function handleFileSelect(e) {
    const files = e.target.files;
    if (files.length > 0) {
        processFile(files[0]);
    }
}

async function processFile(file) {
    if (!file.type.startsWith('image/')) {
        showStatus('Please select an image file', 'error');
        return;
    }

    showStatus('Uploading screenshot...', 'processing');
    
    const formData = new FormData();
    formData.append('file', file);

    try {
        const response = await fetch('/upload-screenshot', {
            method: 'POST',
            body: formData
        });
        
        const result = await response.json();
        
        if (result.success) {
            uploadedFile = file;
            showPreview(result.preview);
            showStatus('Screenshot uploaded successfully');
        } else {
            showStatus(result.error || 'Upload failed', 'error');
        }
    } catch (error) {
        showStatus('Upload error: ' + error.message, 'error');
    }
}

function showPreview(previewDataUrl) {
    previewImage.src = previewDataUrl;
    uploadArea.querySelector('.upload-placeholder').style.display = 'none';
    previewArea.style.display = 'block';
}

function clearUploadedFile() {
    uploadedFile = null;
    previewArea.style.display = 'none';
    uploadArea.querySelector('.upload-placeholder').style.display = 'block';
    fileInput.value = '';
}

async function analyzeSupportCall() {
    const conversation = conversationTextarea.value.trim();
    
    if (!conversation) {
        showStatus('Please enter conversation transcript', 'error');
        return;
    }

    showStatus('Analyzing support call...', 'processing');
    analyzeBtn.classList.add('loading');
    
    const formData = new FormData();
    formData.append('conversation', conversation);
    if (uploadedFile) {
        formData.append('screenshot', uploadedFile);
    }

    try {
        const response = await fetch('/analyze-support-call', {
            method: 'POST',
            body: formData
        });
        
        const result = await response.json();
        
        if (result.error) {
            showStatus(result.error, 'error');
            showGuidance({ error: result.error });
        } else {
            showStatus('Analysis complete');
            showGuidance(result);
        }
    } catch (error) {
        showStatus('Analysis error: ' + error.message, 'error');
        showGuidance({ error: 'Failed to analyze support call' });
    } finally {
        analyzeBtn.classList.remove('loading');
    }
}

async function categorizeIssue() {
    const conversation = conversationTextarea.value.trim();
    
    if (!conversation) {
        showStatus('Please enter conversation transcript', 'error');
        return;
    }

    showStatus('Categorizing issue...', 'processing');
    categorizeBtn.classList.add('loading');
    
    const formData = new FormData();
    formData.append('conversation', conversation);

    try {
        const response = await fetch('/categorize-issue', {
            method: 'POST',
            body: formData
        });
        
        const result = await response.json();
        
        if (result.error) {
            showStatus(result.error, 'error');
        } else {
            showStatus(`Issue categorized: ${result.category}`);
            showCategorization(result);
        }
    } catch (error) {
        showStatus('Categorization error: ' + error.message, 'error');
    } finally {
        categorizeBtn.classList.remove('loading');
    }
}

function showGuidance(result) {
    if (result.error) {
        guidanceContent.innerHTML = `
            <div style="color: #d32f2f; background: #ffebee; padding: 12px; border-radius: 4px;">
                <strong>Error:</strong> ${result.error}
            </div>
        `;
        return;
    }

    if (result.raw_guidance) {
        guidanceContent.innerHTML = `
            <div class="raw-guidance">
                <pre style="white-space: pre-wrap; font-family: inherit;">${result.raw_guidance}</pre>
            </div>
        `;
        return;
    }

    let html = '';
    
    if (result.issue_type) {
        html += `<div class="issue-badge">${result.issue_type} (${result.confidence || 'unknown'} confidence)</div>`;
    }
    
    if (result.summary) {
        html += `<p style="font-weight: 600; margin-bottom: 16px;">${result.summary}</p>`;
    }
    
    if (result.guidance_steps && result.guidance_steps.length > 0) {
        html += '<ol class="guidance-steps">';
        result.guidance_steps.forEach(step => {
            html += `<li>${step}</li>`;
        });
        html += '</ol>';
    }
    
    if (result.escalate) {
        html += `
            <div class="escalation-warning">
                <strong>⚠️ ESCALATION REQUIRED</strong><br>
                ${result.escalation_reason || 'This issue requires senior technician assistance'}
            </div>
        `;
    }
    
    if (result.estimated_time) {
        html += `<p style="margin-top: 12px; color: #666;"><strong>Estimated time:</strong> ${result.estimated_time}</p>`;
    }

    guidanceContent.innerHTML = html;
}

function showCategorization(result) {
    const categoryInfo = `
        <div style="background: #e8f5e8; padding: 12px; border-radius: 4px; margin-bottom: 16px;">
            <strong>Category:</strong> ${result.category}<br>
            <strong>Confidence:</strong> ${result.confidence}
            ${result.keywords ? `<br><strong>Keywords:</strong> ${result.keywords.join(', ')}` : ''}
        </div>
    `;
    guidanceContent.innerHTML = categoryInfo + guidanceContent.innerHTML;
}

function showQuickProcedure(type) {
    const procedures = {
        email: 'Quick Email Setup: 1) Go to Settings > Mail > Accounts 2) Add Account 3) Select provider 4) Enter credentials 5) Verify settings',
        scam: '🚨 SCAM ALERT: 1) Do NOT click any links 2) Do NOT provide passwords 3) Verify with Apple Support directly 4) Report phishing to reportphishing@apple.com',
        ios: 'iOS Troubleshooting: 1) Check iOS version 2) Restart device 3) Check storage space 4) Reset network settings if needed',
        escalate: '🆘 ESCALATION: 1) Document all troubleshooting steps taken 2) Note customer information 3) Transfer to senior technician 4) Provide full context'
    };
    
    guidanceContent.innerHTML = `
        <div style="background: #fff3cd; padding: 16px; border-radius: 4px; border-left: 4px solid #d97757;">
            <h4 style="margin-bottom: 8px; color: #d97757;">Quick Reference - ${type.toUpperCase()}</h4>
            <p>${procedures[type] || 'Procedure not found'}</p>
        </div>
    `;
}

function showStatus(message, type = 'info') {
    statusIndicator.textContent = message;
    statusIndicator.className = 'status-indicator';
    
    if (type === 'processing') {
        statusIndicator.classList.add('processing');
    }
    
    // Auto-clear status after 5 seconds for non-error messages
    if (type !== 'error') {
        setTimeout(() => {
            if (statusIndicator.textContent === message) {
                statusIndicator.textContent = 'Ready';
                statusIndicator.className = 'status-indicator';
            }
        }, 5000);
    }
}

// Initialize call timer simulation
let callStartTime = Date.now();
setInterval(() => {
    const elapsed = Math.floor((Date.now() - callStartTime) / 1000);
    const minutes = Math.floor(elapsed / 60);
    const seconds = elapsed % 60;
    document.getElementById('callTimer').textContent = 
        `${minutes.toString().padStart(2, '0')}:${seconds.toString().padStart(2, '0')}`;
}, 1000);