# AMS Monthly Report Builder

## โครงสร้าง
- `index.html` — ตัว web app (upload, validation, dashboard, AI, export)
- `api/insight.js` — serverless function ที่เรียก AI (เก็บ API key ไว้ฝั่ง server)

## Deploy ขึ้น Vercel (ฟรี)
1. อัปโหลดโฟลเดอร์นี้ขึ้น GitHub repo (private ได้)
2. vercel.com → Add New → Project → Import repo นั้น → Deploy (ไม่ต้องตั้งค่า build)
3. Settings → Environment Variables → ใส่ค่าตามด้านล่าง → Redeploy

## Environment Variables
| ตัวแปร | ใช้เมื่อ |
|---|---|
| `GEMINI_API_KEY` | ใช้ Gemini (ขอ key ฟรีที่ https://aistudio.google.com/app/apikey) |
| `GEMINI_MODEL` | (ไม่บังคับ) ค่าเริ่มต้น `gemini-flash-latest` |
| `AZURE_OPENAI_ENDPOINT`, `AZURE_OPENAI_KEY`, `AZURE_OPENAI_DEPLOYMENT` | ถ้าบริษัทมี Azure OpenAI จะใช้ตัวนี้ก่อน Gemini |
| `APP_PASSCODE` | แนะนำให้ตั้ง กันคนนอกที่ได้ลิงก์ไปใช้ AI quota |

## ข้อมูลที่ส่งไป AI
ส่งเฉพาะตัวเลขสรุปที่ผ่าน validation แล้ว ไม่ส่งข้อมูลรายแถว และ mask ชื่อ company เป็น ENT-01 ก่อนส่ง
Gemini free tier อาจนำข้อมูลไปใช้พัฒนาโมเดล → ขอ approval ก่อนใช้กับข้อมูล client จริง
