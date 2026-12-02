# Ledger — Interest Tracker

A minimal, private, zero-login personal lending & borrowing tracker designed for both desktop and mobile browsers.

## Features
- **Overview**: Principal outside, monthly interest coming in, profit earned so far, expected total profit, overdue clients count, borrowed principal owed, monthly interest paid, interest paid so far, net monthly cashflow, and actionable reminders (Mark paid + Google Calendar).
- **I Lent**: Client records, live interest preview, monthly due date calculation, grace/wait period, automatic daily extra charge after wait period, status badges (`Active`, `Due in X days`, `Waiting period`, `Overdue`, `Closed`), multi-photo security attachments (auto-resized client-side), principal repayment entries, profit tracking, plain-text invoice copy, and WhatsApp invoice sharing.
- **I Borrowed**: Loan records, live interest preview, monthly due dates, status badges (`Active`, `Due in X days`, `Overdue`, `Closed`), mark month paid, principal repayment entries, and outstanding amount.
- **General**: Free, no login, Light & Dark mode, Indian Rupee formatting (`₹1,23,456`), browser-local IndexedDB storage, Copy/Download/Restore JSON backups, and PWA installability.

## Deploy Anywhere (PC & Mobile)
This is a pure static web app with zero build steps. You can deploy the entire folder directly to:
- **Netlify / Vercel / Cloudflare Pages**: Drag and drop the folder or connect the repository (output directory: `.`).
- **GitHub Pages**: Push to a repository and enable Pages from the root branch.
- **Local PC**: Open `index.html` directly in your browser, or run `python -m http.server 8080` and open `http://localhost:8080`.
- **Mobile PWA**: Once hosted on HTTPS, open the URL on iOS Safari (*Share → Add to Home Screen*) or Android Chrome (*Install App*).

