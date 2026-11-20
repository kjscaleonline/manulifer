import { initializeApp } from 'https://www.gstatic.com/firebasejs/10.12.5/firebase-app.js';
import { collection, getDocs, getFirestore, query, where } from 'https://www.gstatic.com/firebasejs/10.12.5/firebase-firestore.js';
import { firebaseConfig } from './firebase-config.js';

const app = initializeApp(firebaseConfig, 'advisor-directory');
const db = getFirestore(app);
const grid = document.querySelector('.agent-grid');
if (grid) {
  try {
    const snapshot = await getDocs(query(collection(db, 'advisors'), where('active', '==', true)));
    const records = snapshot.docs.map((entry) => ({ id: entry.id, ...entry.data() }));
    const existing = new Set([...grid.querySelectorAll('.agent-main h3')].map((heading) => heading.textContent.trim().toLowerCase()));
    records.forEach((advisor) => {
      const name = String(advisor.name || 'Advisor').trim();
      if (existing.has(name.toLowerCase())) return;
      const initials = name.split(/\s+/).slice(0, 2).map((part) => part.charAt(0)).join('').toUpperCase();
      const card = document.createElement('article');
      card.className = 'agent-card';
      const avatar = document.createElement('div');
      avatar.className = 'agent-avatar';
      avatar.setAttribute('aria-label', 'Advisor initials');
      avatar.textContent = initials || 'A';
      const details = document.createElement('div');
      details.className = 'agent-main';
      const status = document.createElement('span');
      status.className = 'status-pill';
      status.textContent = 'Currently registered';
      const heading = document.createElement('h3');
      heading.textContent = name;
      const position = document.createElement('p');
      position.className = 'agent-position';
      position.textContent = 'Manulife Financial Advisor';
      details.append(status, heading, position);
      if (advisor.bio) {
        const bio = document.createElement('p');
        bio.className = 'agent-position';
        bio.textContent = advisor.bio;
        details.append(bio);
      }
      const meta = document.createElement('div');
      meta.className = 'agent-meta';
      [advisor.code && `Code: ${advisor.code}`, advisor.specialties].filter(Boolean).forEach((value) => {
        const item = document.createElement('span');
        item.textContent = value;
        meta.append(item);
      });
      if (meta.childElementCount) details.append(meta);
      const actions = document.createElement('div');
      actions.className = 'agent-actions';
      const booking = document.createElement('button');
      booking.className = 'primary-btn';
      booking.type = 'button';
      booking.textContent = 'Book Consultation';
      booking.addEventListener('click', () => { window.location.href = '../booking/booking.html'; });
      actions.append(booking);
      card.append(avatar, details, actions);
      grid.append(card);
    });
    const count = document.querySelector('.summary-box strong');
    if (count) count.textContent = String(grid.querySelectorAll('.agent-card').length).padStart(2, '0');
  } catch (error) {
    console.error('Unable to load additional advisor profiles; keeping the existing directory intact.', error);
  }
}
