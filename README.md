# Nexus chat

Customer-support chat built with Next.js and Firebase. Customers sign up, ask to
join a company by its company ID, and once a company admin approves them they can
chat with that company's support team (text and images).

Live site: https://nexus-chat-tan.vercel.app

## Company registration requests

The "Contact for Company Setup" page (`/contact`) sends each request to
Formspree (form `mdaypkjw`, set in `app/contact/page.tsx`). Formspree emails it
to the address on that Formspree account, and every request is also listed in
the Formspree dashboard at https://formspree.io under that form. Nothing is
saved in Firestore. Each request includes: company name, requested company ID,
contact name, contact email, team size and message.

To approve a request, set the company up by hand (see "Adding a company or an
admin" below).

## Run it locally

```bash
npm install
npm run dev
```

Open http://localhost:3000. The app talks to the live Firebase project
`dologaming-4278e` (default Firestore database), configured in `app/lib/firebase.ts`.

## Pages

| Page | Who | What |
| --- | --- | --- |
| `/signup`, `/login` | Customers | Create an account or sign in |
| `/dashboard` | Customers | Join companies, chat with each company |
| `/admin` | Admins | Admin sign-in |
| `/admin/dashboard` | Admins | Approve join requests, answer chats |

## How data is stored

- `users/{uid}`: profile (email, role `user` or `admin`, online status, and the
  `displayName`, `phone` and `about` each person edits from the Account button). Admins also
  have `companyId` and `companyName`.
- `users/{uid}/memberships/{companyId}`: the customer's copy of each join request.
- `companies/{companyId}`: a company (`name`, plus optional `description`, `website`,
  `supportEmail`, `phone`). The company's admin can edit these from the Account button
  in the admin dashboard; customers see them in the chat header.
  - `memberships/{uid}`: the company's copy of each join request (`pending` or `approved`).
  - `conversations/{uid}`: one customer's chat with the company (last message, unread counts).
    - `messages/{id}`: chat messages.
    - `typing/{admin|user}`: typing indicators.
- Storage `company_chat_images/{companyId}/{uid}/...`: images sent in chats.

## Adding a company or an admin

There is no screen for this yet. In the Firebase console:

1. Create `companies/{companyId}` with a `name` field. The document ID is the
   company ID customers type in to join.
2. Have the admin sign up normally, then edit their `users/{uid}` document: set
   `role` to `admin`, and `companyId` and `companyName` to the company's values.
   Users can't change these fields themselves; the security rules block it.

## Security rules

Firestore and Storage rules live in `firestore.rules` and `storage.rules`. Deploy
them with the Firebase CLI:

```bash
npx firebase-tools login
npx firebase-tools deploy --only firestore:rules,storage
```

The first Storage deploy asks to let Storage rules read Firestore (they check
whether someone is a company admin). Answer yes.

## Push notifications

The app saves each browser's push token on `users/{uid}.fcmToken` (customers and
admins). The Cloud Function in `functions/` sends the notification:

- a customer writes: every admin of that company gets a push
- an admin writes: the customer gets a push

Cloud Functions need the Firebase **Blaze** (pay as you go) plan. Deploy with:

```bash
cd functions && npm install && cd ..
npx firebase-tools deploy --only functions
```

Optionally set `APP_URL` (for example `https://your-domain.com`) in
`functions/.env` so tapping a notification opens the app.

## Moving chats from the old `chats` collection

Before companies existed, each customer's chat lived in `chats/{uid}`. The app no
longer reads that collection. `functions/scripts/move-old-chats.js` copies those
chats into a company (it never deletes the originals, and running it twice
doesn't duplicate anything):

```bash
cd functions
gcloud auth application-default login
node scripts/move-old-chats.js --company=<companyId>          # dry run, changes nothing
node scripts/move-old-chats.js --company=<companyId> --apply  # copy
```

## Deploy the app

The app is a standard Next.js app (for example on Vercel). Run `npm run build`
first to check it builds.
