# Formika – AI-Powered Form Platform

Formika is a proof-of-concept (POC) for a sector-independent form platform that simplifies form creation and completion using artificial intelligence.

The project aims to make form processes more efficient by combining AI-powered form generation, document analysis, evidence-based answer suggestions, and customer approval.

## Key Features

- **AI Form Generation:** Create forms and questions from natural language descriptions.
- **Multi-Sector Support:** Adaptable form templates for different industries.
- **Document Analysis:** Extract relevant information from uploaded documents.
- **AI-Powered Suggestions:** Generate answers based on available information and show supporting evidence.
- **Customer Approval:** Allow customers to review, approve, or edit suggested answers.
- **Flexible Form Editing:** Customize form questions, sections, and settings.

## Use Cases

- Real Estate
- Human Resources
- Healthcare
- Education
- Hospitality
- Customer Information Collection
- Surveys and Feedback
- Any form-based workflow across different industries

## Getting Started

**Requirements:** Node.js 18.18 or later.

1. Clone the repository.
2. Run `npm start` or execute `Baslat.bat` on Windows.
3. Open `http://localhost:3000` in your browser.

AI-powered features use Gemini. Set `GEMINI_API_KEY` in the root `.env` file;
`GEMINI_MODEL` is optional and defaults to `gemini-3.5-flash-lite`. The same key is
used for form generation, document analysis, suggestions, and audio transcription.

## Form Roles

- Form creators use the management area at `/yonetim` to create, edit, preview, and share forms.
- A form's `/f/{id}` link is the standalone page to send to respondents.
- The management area's **Önizle** action opens `/onizleme/{id}`. Preview answers are not saved or submitted.
- The form-ready dialog's **Önizlemeyi aç** button opens the creator-only preview; the respondent link remains separate. Creators can delete a form from its card; confirmation warns that its submitted responses will also be permanently deleted.
- Creators can review submitted entries from **Yanıtlar** in the management sidebar. The bell beside the theme toggle shows unread responses and checks for new submissions every 20 seconds while management is open.
- **Formlarım** can be filtered by a creation-date range; each form card shows its creation date.
- Submitted responses are grouped by form. On respondent pages, the completion bar appears above the questions and the next section opens automatically when all required questions in the current section are answered; optional questions can be skipped.
- Unsubmitted progress is kept per browser tab, so separate respondents using the same form link do not share draft answers. After a successful submission, that tab's draft is cleared.
- Respondents can record audio in a supported browser or upload an audio file. The transcript is shown for review and editing before answer suggestions are requested; suggestions show their source file or transcript and supporting evidence.
- Form content keeps the language in which it was authored. The built-in UK property questionnaire remains in English; Turkish management-interface labels do not change question text or saved answers.
- Older `?form={id}` links continue to open the respondent page and move to the new `/f/{id}` address.

Creators can register and sign in with an email address and password at `/yonetim`. Each account sees only the forms and responses it owns; the first registered account adopts existing unowned forms. Passwords are stored as scrypt hashes and authenticated sessions use an HttpOnly cookie. Respondents can open shared form links without logging in.

Google sign-in is not enabled; this version uses email and password accounts.

## Project Status

Formika is currently under development as a proof of concept. Its features and supported use cases will evolve throughout the development process.
