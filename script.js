document.addEventListener('DOMContentLoaded', () => {
  const modalBackdrop = document.querySelector('.modal-backdrop');
  const closeModalButtons = document.querySelectorAll('[data-open-modal], .modal-close');
  const filterButtons = document.querySelectorAll('.filter-btn');
  const productCards = document.querySelectorAll('.mini-product');
  const inquiryForm = document.getElementById('inquiry-form');

  const openModal = () => {
    modalBackdrop?.classList.add('is-open');
    modalBackdrop?.setAttribute('aria-hidden', 'false');
  };

  const closeModal = () => {
    modalBackdrop?.classList.remove('is-open');
    modalBackdrop?.setAttribute('aria-hidden', 'true');
  };

  closeModalButtons.forEach((button) => {
    button.addEventListener('click', (event) => {
      if (event.currentTarget instanceof HTMLElement && event.currentTarget.hasAttribute('data-open-modal')) {
        openModal();
      } else {
        closeModal();
      }
    });
  });

  modalBackdrop?.addEventListener('click', (event) => {
    if (event.target === modalBackdrop) {
      closeModal();
    }
  });

  document.addEventListener('keydown', (event) => {
    if (event.key === 'Escape') {
      closeModal();
    }
  });

  filterButtons.forEach((button) => {
    button.addEventListener('click', () => {
      const selectedFilter = button.dataset.filter;

      filterButtons.forEach((item) => item.classList.toggle('is-active', item === button));

      productCards.forEach((card) => {
        const category = card.dataset.category;
        const shouldShow = selectedFilter === 'all' || category === selectedFilter;
        card.classList.toggle('hidden', !shouldShow);
      });
    });
  });

  inquiryForm?.addEventListener('submit', (event) => {
    event.preventDefault();

    const formData = new FormData(inquiryForm);
    const name = formData.get('name') || 'Client';
    const email = formData.get('email') || '';
    const phone = formData.get('phone') || '';
    const product = formData.get('product') || 'Not sure yet';
    const message = formData.get('message') || '';

    const subject = encodeURIComponent(`KJScale Life Inquiry - ${product}`);
    const body = encodeURIComponent(
      `Full Name: ${name}\nEmail: ${email}\nPhone: ${phone}\nProduct Interest: ${product}\n\nMessage:\n${message}`
    );

    window.location.href = `mailto:prince_p_garcia@manulife.com.ph?subject=${subject}&body=${body}`;
    closeModal();
    inquiryForm.reset();
  });
});
