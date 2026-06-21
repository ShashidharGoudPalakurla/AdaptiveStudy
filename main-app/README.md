AdaptiveStudy main app

This is the first-pass main learning experience that follows the login page.

Flow

1. User lands on the subject intake screen.
2. User enters a subject and reason for studying.
3. The app generates a 10-question diagnostic quiz.
4. Based on the result, a lesson plan is generated.
5. The user chats with the AI prep coach for 2-3 exchanges.
6. The user chooses either prep more or take the test.
7. Each lesson topic unlocks a 5-6 question topic quiz.
8. After all topics are complete, the grand test runs with 25 questions.
9. The app shows final guidance and next steps.

How to run

Serve the repository from the root so all folders resolve correctly:

```bash
cd C:\Users\Lenovo\Documents\GitHub\AdaptiveStudy
python -m http.server 8000
```

Then open:

- `http://localhost:8000/` redirects to the landing page
- `http://localhost:8000/login-page/` for login
- `http://localhost:8000/main-app/` for the main experience

Optional Groq prep hook

If you want the chat coach to use Groq instead of the local fallback, set a browser-global variable before loading `main-app/app.js`:

```html
<script>
  window.__ADAPTIVE_STUDY_GROQ_API_KEY__ = 'your_key_here';
  window.__ADAPTIVE_STUDY_GROQ_MODEL__ = 'llama-3.1-70b-versatile';
</script>
```

If no key is present, the app uses a deterministic local prep coach fallback so the UI still works.

Notes

- The login page stores a small session object in `localStorage` under `adaptiveStudySession` so the main app can greet the user.
- This is a frontend MVP. If you want real persistence for quiz results, topic progress, or test history, wire the app to a backend store next.
