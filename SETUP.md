# MH2 Chat setup (step by step)

1. Firebase Console e dui database er data Export kore backup rakhun.
2. Account project (mh2chat-server2-account-mng) > Realtime Database > Rules: firebase/account-rules.json paste > Publish.
3. Chat project (mh2chat) > Authentication > Email/Password Enable > admin user banan (account admin er moto same email + password).
   Tarpor Settings > User actions e sign-up bondho korun. Oi user er UID copy korun.
4. firebase/chat-rules.json e CHAT_ADMIN_UID (2 jaygay) oi UID diye bodlan > chat project e Publish.
5. Apps Script: apps-script/Code.gs paste > testMail Run > Deploy (Web app, Execute as: Me, Access: Anyone) > URL copy.
6. Vercel: app folder theke `vercel --prod`. Environment Variables: SA_ACCOUNT, SA_CHAT (service account JSON).
   App er purono domain e thakle chat history thakbe. Onno domain hole js/config.js e API_URL ar Vercel e ALLOWED_ORIGINS din.
7. Admin: admin folder theke alada Vercel project e `vercel --prod` (variable lagbe na).
8. Admin login > Apps Script > URL Save > OTP pathan (test).
9. Test: Register > OTP > Login > message > Forgot password > Report.

Purono message (30 min) o status (24 ghonta) app er server nije muche, keu app use korle. Apps Script er purono cleanup trigger muche din.
