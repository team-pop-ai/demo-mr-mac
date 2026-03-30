import os
import json
from fastapi import FastAPI, Request, UploadFile, File, Form
from fastapi.templating import Jinja2Templates
from fastapi.staticfiles import StaticFiles
from fastapi.responses import HTMLResponse, JSONResponse
import anthropic
import uvicorn
import base64
from PIL import Image
import io

app = FastAPI(title="Mr. Mac Support Copilot")

templates = Jinja2Templates(directory="templates")
app.mount("/static", StaticFiles(directory="static"), name="static")

def load_json(path, default=None):
    try:
        with open(path) as f:
            return json.load(f)
    except (FileNotFoundError, json.JSONDecodeError):
        return default if default is not None else []

@app.get("/", response_class=HTMLResponse)
async def home(request: Request):
    return templates.TemplateResponse(request=request, name="index.html", context={})

@app.post("/analyze-support-call")
async def analyze_support_call(
    conversation: str = Form(...),
    screenshot: UploadFile = File(None)
):
    if not conversation.strip():
        return {"error": "Conversation transcript required"}
    
    try:
        client = anthropic.Anthropic(api_key=os.environ["ANTHROPIC_API_KEY"])
        
        # Prepare content for Claude
        content = [{"type": "text", "text": f"CONVERSATION TRANSCRIPT:\n{conversation}"}]
        
        # Add screenshot if provided
        if screenshot and screenshot.content_type.startswith("image/"):
            image_bytes = await screenshot.read()
            image = Image.open(io.BytesIO(image_bytes))
            # Convert to RGB if necessary
            if image.mode != "RGB":
                image = image.convert("RGB")
            
            # Resize if too large
            max_size = (1024, 1024)
            image.thumbnail(max_size, Image.Resampling.LANCZOS)
            
            # Convert to base64
            buffer = io.BytesIO()
            image.save(buffer, format="JPEG", quality=85)
            image_b64 = base64.b64encode(buffer.getvalue()).decode()
            
            content.append({
                "type": "image",
                "source": {
                    "type": "base64",
                    "media_type": "image/jpeg",
                    "data": image_b64
                }
            })
        
        system_prompt = """You are an expert Apple technician assistant helping junior technicians during live support calls.

ANALYZE the conversation transcript and any provided screenshot to:
1. Identify the specific technical issue
2. Categorize the problem type (email setup, iOS issue, scam detection, hardware problem)
3. Provide step-by-step guidance in clear, technician-friendly language
4. Flag if escalation to senior technician is needed

FORMAT your response as JSON:
{
  "issue_type": "brief category",
  "confidence": "high/medium/low",
  "summary": "one-sentence problem description", 
  "guidance_steps": ["step 1", "step 2", "step 3"],
  "escalate": true/false,
  "escalation_reason": "reason if escalation needed",
  "estimated_time": "X minutes"
}

Focus on actionable steps the technician can immediately follow."""

        msg = client.messages.create(
            model=os.environ.get("ANTHROPIC_MODEL", "claude-3-haiku-20240307"),
            max_tokens=2000,
            system=system_prompt,
            messages=[{"role": "user", "content": content}]
        )
        
        # Try to parse as JSON, fallback to text response
        try:
            response_text = msg.content[0].text
            if response_text.strip().startswith('{'):
                result = json.loads(response_text)
                return result
            else:
                return {"raw_guidance": response_text}
        except json.JSONDecodeError:
            return {"raw_guidance": msg.content[0].text}
            
    except Exception as e:
        return {"error": f"Analysis failed: {str(e)}"}

@app.post("/upload-screenshot")
async def upload_screenshot(file: UploadFile = File(...)):
    if not file.content_type.startswith("image/"):
        return {"error": "Please upload an image file"}
    
    try:
        # Process image for preview
        image_bytes = await file.read()
        image = Image.open(io.BytesIO(image_bytes))
        
        # Create thumbnail for preview
        image.thumbnail((300, 300), Image.Resampling.LANCZOS)
        buffer = io.BytesIO()
        image.save(buffer, format="JPEG", quality=80)
        preview_b64 = base64.b64encode(buffer.getvalue()).decode()
        
        return {
            "success": True,
            "filename": file.filename,
            "preview": f"data:image/jpeg;base64,{preview_b64}",
            "size": f"{len(image_bytes)} bytes"
        }
    except Exception as e:
        return {"error": f"Upload failed: {str(e)}"}

@app.post("/categorize-issue")
async def categorize_issue(conversation: str = Form(...)):
    if not conversation.strip():
        return {"error": "Conversation required"}
    
    try:
        client = anthropic.Anthropic(api_key=os.environ["ANTHROPIC_API_KEY"])
        
        system_prompt = """You are categorizing Apple support issues for technician routing.

ANALYZE this conversation and categorize the issue type.

Common categories:
- email_setup: iPhone/Mac mail configuration problems
- ios_issues: iPhone/iPad software problems, updates, settings
- scam_detection: Phishing emails, fake Apple alerts, social engineering
- hardware: Physical device problems, repairs needed
- apple_id: Account issues, password resets, two-factor authentication
- app_issues: Third-party app problems on Apple devices

Return JSON: {"category": "category_name", "confidence": "high/medium/low", "keywords": ["key", "terms", "found"]}"""

        msg = client.messages.create(
            model=os.environ.get("ANTHROPIC_MODEL", "claude-3-haiku-20240307"),
            max_tokens=1000,
            system=system_prompt,
            messages=[{"role": "user", "content": conversation}]
        )
        
        try:
            result = json.loads(msg.content[0].text)
            return result
        except json.JSONDecodeError:
            return {"category": "unknown", "confidence": "low", "raw": msg.content[0].text}
            
    except Exception as e:
        return {"error": f"Categorization failed: {str(e)}"}

if __name__ == "__main__":
    port = int(os.environ.get("PORT", 8000))
    uvicorn.run(app, host="0.0.0.0", port=port)