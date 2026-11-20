# Advisor portal Firebase setup

The advisor portal is a static Firebase web client. Its pages and JavaScript are in `advisors/`; Firestore access is controlled by `firestore.rules`.

## Firebase Console setup

1. In Firebase Console, create/select project `kjscale-advisor` and add a Web app.
2. In **Authentication → Sign-in method**, enable **Email/Password**.
3. In **Authentication → Settings → Authorized domains**, add the production website host and `localhost` if you test locally.
4. Create a Firestore database and select a nearby permanent location.
5. Put the Firebase Web App config into `advisors/firebase-config.js`. Firebase browser configuration is not an admin credential; never commit service-account private keys.
6. Publish the rules from `firestore.rules` in **Firestore Database → Rules**, or deploy with Firebase CLI: `firebase deploy --only firestore:rules`.
7. Serve the repository over HTTP/HTTPS (not by opening the HTML with `file://`) and open `/advisors/portal.html`.

## Bootstrap the first manager securely

The first manager must be provisioned by an administrator. In Authentication, create the manager account with Email/Password and copy its UID. In Firestore, create `users/{UID}` with fields `uid` (string, same UID), `name` (string), `email` (string, same as the verified account email), `role` (string `manager`). Do not add a public manager-creation form. Self-registration only creates the fixed `advisor` role; Firestore rules prevent changing it to manager.

## Portal behavior

- Advisors may self-register. Their Firestore profile is initially inactive and hidden from the public directory until manager approval.
- Managers may create, edit, approve/hide, and delete directory profile records. Creating a directory profile does not create Authentication credentials; the advisor creates their own account.
- Signed-in advisors can publish and read text posts.
- Managers add HTTPS promotional-material links; signed-in advisors can view and download them.
- Existing static listing card remains in `advisors/list.html`; to append approved Firestore advisors without replacing that fallback, add `<script type="module" src="advisor-list.js"></script>` immediately before its closing `</body>` tag.

## Deploying / hosting

No Firebase Storage upload is configured: promotional files are linked by HTTPS URL. Store files in an access-controlled organization-approved location and add only links the audience is authorized to download. If you later need private file storage, configure Firebase Storage and strict Storage rules separately. Test rules with the Firebase Emulator Suite before production. Never use open rules such as `allow read, write: if true`.
