import { initializeApp } from 'https://www.gstatic.com/firebasejs/10.12.5/firebase-app.js';
import {
  createUserWithEmailAndPassword,
  getAuth,
  onAuthStateChanged,
  sendPasswordResetEmail,
  signInWithEmailAndPassword,
  signOut
} from 'https://www.gstatic.com/firebasejs/10.12.5/firebase-auth.js';
import {
  addDoc,
  collection,
  deleteDoc,
  doc,
  getDoc,
  getDocs,
  getFirestore,
  limit,
  orderBy,
  query,
  serverTimestamp,
  setDoc,
  updateDoc,
  writeBatch
} from 'https://www.gstatic.com/firebasejs/10.12.5/firebase-firestore.js';
import { firebaseConfig } from './firebase-config.js';

const app = initializeApp(firebaseConfig);
const auth = getAuth(app);
const db = getFirestore(app);
const $ = (id) => document.getElementById(id);
let isSignUp = false;
let signedInUser = null;
let manager = false;
let advisorCache = [];

function showMessage(id, message) { const node = $(id); if (node) node.textContent = message; }
function clean(value, max = 500) { return String(value || '').trim().slice(0, max); }
function safeError(error) {
  const messages = {
    'auth/invalid-credential': 'Email or password is incorrect.',
    'auth/email-already-in-use': 'An account already uses this email. Try signing in.',
    'auth/weak-password': 'Choose a password with at least 8 characters.',
    'auth/too-many-requests': 'Too many attempts. Please wait and try again.',
    'permission-denied': 'You do not have permission for that action. Check the Firebase security rules and your account role.'
  };
  return messages[error.code] || error.message || 'Something went wrong. Please try again.';
}
function escapeHtml(value) {
  return String(value ?? '').replace(/[&<>"']/g, (char) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[char]));
}
function toggleAuthMode() {
  isSignUp = !isSignUp;
  $('auth-heading').textContent = isSignUp ? 'Create advisor account' : 'Sign in';
  $('auth-submit').textContent = isSignUp ? 'Create account' : 'Sign in';
  $('auth-toggle').textContent = isSignUp ? 'Already have an account? Sign in' : 'Create advisor account';
  $('signup-fields').hidden = !isSignUp;
  $('signup-name').required = isSignUp;
  $('auth-password').autocomplete = isSignUp ? 'new-password' : 'current-password';
  showMessage('auth-message', '');
}
$('auth-toggle').addEventListener('click', (event) => { event.preventDefault(); toggleAuthMode(); });
$('reset-password').addEventListener('click', async (event) => {
  event.preventDefault();
  const email = clean($('auth-email').value, 254);
  if (!email) { showMessage('auth-message', 'Enter your email first, then choose Reset password.'); return; }
  try { await sendPasswordResetEmail(auth, email); showMessage('auth-message', 'If an account exists for that address, a password reset email has been sent.'); }
  catch (error) { showMessage('auth-message', safeError(error)); }
});
$('auth-form').addEventListener('submit', async (event) => {
  event.preventDefault();
  const email = clean($('auth-email').value, 254).toLowerCase();
  const password = $('auth-password').value;
  $('auth-submit').disabled = true;
  showMessage('auth-message', 'Please wait…');
  try {
    if (!isSignUp) {
      await signInWithEmailAndPassword(auth, email, password);
      return;
    }
    const name = clean($('signup-name').value, 120);
    const code = clean($('signup-code').value, 40);
    const specialties = clean($('signup-specialties').value, 160);
    const credential = await createUserWithEmailAndPassword(auth, email, password);
    const uid = credential.user.uid;
    const profile = { uid, name, email, role: 'advisor', createdAt: serverTimestamp() };
    const advisor = { uid, name, email, code, specialties, bio: '', active: false, createdAt: serverTimestamp() };
    const batch = writeBatch(db);
    batch.set(doc(db, 'users', uid), profile);
    batch.set(doc(db, 'advisors', uid), advisor);
    await batch.commit();
    showMessage('auth-message', 'Account created. Your advisor listing is pending manager approval.');
  } catch (error) { showMessage('auth-message', safeError(error)); }
  finally { $('auth-submit').disabled = false; }
});
$('logout').addEventListener('click', () => signOut(auth));

async function getRole(user) {
  const snapshot = await getDoc(doc(db, 'users', user.uid));
  if (!snapshot.exists()) throw new Error('Your account profile is missing. Contact a manager for help.');
  return snapshot.data().role === 'manager' ? 'manager' : 'advisor';
}
function setProfileForm(profile = {}) {
  $('profile-name').value = profile.name || '';
  $('profile-code').value = profile.code || '';
  $('profile-specialties').value = profile.specialties || '';
  $('profile-bio').value = profile.bio || '';
}
$('my-profile-form').addEventListener('submit', async (event) => {
  event.preventDefault();
  if (!signedInUser) return;
  const profile = {
    uid: signedInUser.uid,
    name: clean($('profile-name').value, 120),
    email: signedInUser.email || '',
    code: clean($('profile-code').value, 40),
    specialties: clean($('profile-specialties').value, 160),
    bio: clean($('profile-bio').value, 500),
    active: false,
    updatedAt: serverTimestamp()
  };
  try {
    const current = await getDoc(doc(db, 'advisors', signedInUser.uid));
    if (current.exists() && current.data().active === true) profile.active = true;
    await setDoc(doc(db, 'advisors', signedInUser.uid), profile, { merge: true });
    await updateDoc(doc(db, 'users', signedInUser.uid), { name: profile.name });
    showMessage('profile-message', profile.active ? 'Profile saved.' : 'Profile saved. A manager must approve it before it appears in the public directory.');
    if (manager) await loadAgents();
  } catch (error) { showMessage('profile-message', safeError(error)); }
});

async function loadAgents() {
  if (!manager) return;
  try {
    const snapshot = await getDocs(query(collection(db, 'advisors'), orderBy('name')));
    advisorCache = snapshot.docs.map((entry) => ({ id: entry.id, ...entry.data() }));
    $('agent-rows').innerHTML = advisorCache.map((agent) => `<tr><td>${escapeHtml(agent.name)}<br><small>${escapeHtml(agent.email || '')}</small></td><td>${escapeHtml(agent.code || '—')}<br>${escapeHtml(agent.specialties || '—')}</td><td>${agent.active ? 'Published' : 'Pending / hidden'}</td><td><button class="primary-btn" type="button" data-action="toggle" data-id="${escapeHtml(agent.id)}">${agent.active ? 'Hide' : 'Approve'}</button> <button type="button" data-action="edit" data-id="${escapeHtml(agent.id)}">Edit</button> <button type="button" data-action="delete" data-id="${escapeHtml(agent.id)}">Delete</button></td></tr>`).join('') || '<tr><td colspan="4">No advisor profiles yet.</td></tr>';
  } catch (error) { showMessage('agent-message', safeError(error)); }
}
$('agent-rows').addEventListener('click', async (event) => {
  const button = event.target.closest('button[data-action]');
  if (!button || !manager) return;
  const agent = advisorCache.find((item) => item.id === button.dataset.id);
  if (!agent) return;
  try {
    if (button.dataset.action === 'toggle') await updateDoc(doc(db, 'advisors', agent.id), { active: !agent.active, updatedAt: serverTimestamp() });
    if (button.dataset.action === 'delete' && window.confirm(`Delete the public profile for ${agent.name}? This does not delete their sign-in account.`)) await deleteDoc(doc(db, 'advisors', agent.id));
    if (button.dataset.action === 'edit') {
      const name = clean(window.prompt('Advisor name', agent.name), 120);
      if (!name) return;
      const code = clean(window.prompt('Advisor code', agent.code || ''), 40);
      const specialties = clean(window.prompt('Specialties', agent.specialties || ''), 160);
      await updateDoc(doc(db, 'advisors', agent.id), { name, code, specialties, updatedAt: serverTimestamp() });
    }
    await loadAgents();
  } catch (error) { showMessage('agent-message', safeError(error)); }
});
$('create-agent-form').addEventListener('submit', async (event) => {
  event.preventDefault();
  if (!manager) return;
  try {
    await addDoc(collection(db, 'advisors'), {
      name: clean($('new-agent-name').value, 120),
      email: clean($('new-agent-email').value, 254).toLowerCase(),
      code: clean($('new-agent-code').value, 40),
      specialties: clean($('new-agent-specialties').value, 160),
      bio: clean($('new-agent-bio').value, 500),
      active: false,
      createdAt: serverTimestamp()
    });
    event.target.reset();
    showMessage('agent-message', 'Advisor profile created as pending. Approve it when it is ready to publish.');
    await loadAgents();
  } catch (error) { showMessage('agent-message', safeError(error)); }
});

$('post-form').addEventListener('submit', async (event) => {
  event.preventDefault();
  try {
    await addDoc(collection(db, 'posts'), { text: clean($('post-text').value, 2000), authorUid: signedInUser.uid, authorName: clean($('profile-name').value || signedInUser.email, 120), createdAt: serverTimestamp() });
    $('post-text').value = '';
    showMessage('post-message', 'Your post is available to signed-in advisors.');
    await loadPosts();
  } catch (error) { showMessage('post-message', safeError(error)); }
});
async function loadPosts() {
  try {
    const snapshot = await getDocs(query(collection(db, 'posts'), orderBy('createdAt', 'desc'), limit(50)));
    $('posts').innerHTML = snapshot.docs.map((entry) => {
      const post = entry.data();
      const date = post.createdAt?.toDate ? post.createdAt.toDate().toLocaleString() : 'Just now';
      return `<article class="portal-item"><h3>${escapeHtml(post.authorName || 'Advisor')}</h3><p>${escapeHtml(post.text).replace(/\n/g, '<br>')}</p><time>${escapeHtml(date)}</time></article>`;
    }).join('') || '<p class="portal-muted">No posts yet.</p>';
  } catch (error) { $('posts').textContent = safeError(error); }
}
$('material-form').addEventListener('submit', async (event) => {
  event.preventDefault();
  if (!manager) return;
  const url = clean($('material-url').value, 1000);
  if (!url.startsWith('https://')) { showMessage('material-message', 'Use an HTTPS download link.'); return; }
  try {
    await addDoc(collection(db, 'promotionalMaterials'), { title: clean($('material-title').value, 120), url, createdAt: serverTimestamp() });
    event.target.reset();
    showMessage('material-message', 'Download material added.');
    await loadMaterials();
  } catch (error) { showMessage('material-message', safeError(error)); }
});
async function loadMaterials() {
  try {
    const snapshot = await getDocs(query(collection(db, 'promotionalMaterials'), orderBy('createdAt', 'desc'), limit(100)));
    $('materials').innerHTML = snapshot.docs.map((entry) => {
      const item = entry.data();
      const href = typeof item.url === 'string' && item.url.startsWith('https://') ? item.url : '';
      return `<article class="portal-item"><h3>${escapeHtml(item.title || 'Promotional material')}</h3>${href ? `<a href="${escapeHtml(href)}" target="_blank" rel="noopener noreferrer" download>Download material</a>` : '<p>Download link unavailable.</p>'}</article>`;
    }).join('') || '<p class="portal-muted">No materials available yet.</p>';
  } catch (error) { $('materials').textContent = safeError(error); }
}

onAuthStateChanged(auth, async (user) => {
  signedInUser = user;
  $('auth-panel').hidden = Boolean(user);
  $('dashboard').hidden = !user;
  if (!user) { manager = false; return; }
  try {
    const role = await getRole(user);
    manager = role === 'manager';
    $('welcome-title').textContent = `Welcome, ${user.displayName || user.email || 'advisor'}`;
    $('role-label').textContent = manager ? 'Manager access' : 'Advisor access';
    $('manager-section').hidden = !manager;
    $('material-form').hidden = !manager;
    const advisorSnapshot = await getDoc(doc(db, 'advisors', user.uid));
    setProfileForm(advisorSnapshot.exists() ? advisorSnapshot.data() : { name: user.displayName || '' });
    await Promise.all([loadPosts(), loadMaterials(), loadAgents()]);
  } catch (error) {
    showMessage('auth-message', safeError(error));
    await signOut(auth);
  }
});
