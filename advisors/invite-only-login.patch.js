<script>
window.addEventListener('DOMContentLoaded', () => {
  const button = document.getElementById('open-register-modal');
  button?.addEventListener('click', (event) => {
    event.preventDefault();
    const status = document.getElementById('login-status');
    if (status) status.textContent = 'Account registration is invite-only. Ask an authorized administrator for a referral link.';
  });
});
</script>
