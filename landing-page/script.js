const root = document.documentElement;

const progressFill = document.querySelector('.scroll-progress span');
const revealTargets = document.querySelectorAll('.reveal');
const heroVisual = document.querySelector('.hero-visual');
const topbar = document.querySelector('.topbar');
const enterAppBtn = document.getElementById('enterAppBtn');

function redirectToApp() {
  // Navigate users to the login page first (then they can continue to the main app)
  window.location.href = '/login-page/';
}

enterAppBtn?.addEventListener('click', redirectToApp);

function updateScrollProgress() {
  const scrollTop = window.scrollY || window.pageYOffset;
  const maxScroll = document.documentElement.scrollHeight - window.innerHeight;
  const progress = maxScroll > 0 ? scrollTop / maxScroll : 0;
  if (progressFill) {
    progressFill.style.transform = `scaleX(${progress})`;
  }
}

function handleHeroParallax() {
  if (!heroVisual) return;
  const offset = window.scrollY * 0.08;
  heroVisual.style.transform = `translateY(${offset}px)`;
}

function updateTopbar() {
  if (!topbar) return;
  const scrolled = window.scrollY > 18;
  topbar.style.background = scrolled ? 'rgba(16, 13, 18, 0.76)' : 'rgba(16, 13, 18, 0.52)';
  topbar.style.borderBottomColor = scrolled ? 'rgba(255, 255, 255, 0.12)' : 'rgba(255, 255, 255, 0.08)';
}

const revealObserver = new IntersectionObserver((entries) => {
  entries.forEach((entry) => {
    if (entry.isIntersecting) {
      entry.target.classList.add('in-view');
      revealObserver.unobserve(entry.target);
    }
  });
}, { threshold: 0.15, rootMargin: '0px 0px -80px 0px' });

revealTargets.forEach((element) => revealObserver.observe(element));

document.querySelectorAll('a[href^="#"]').forEach((anchor) => {
  anchor.addEventListener('click', (event) => {
    const target = anchor.getAttribute('href');
    if (!target || target === '#') return;
    const element = document.querySelector(target);
    if (element) {
      event.preventDefault();
      element.scrollIntoView({ behavior: 'smooth', block: 'start' });
    }
  });
});

window.addEventListener('scroll', () => {
  updateScrollProgress();
  handleHeroParallax();
  updateTopbar();
}, { passive: true });

window.addEventListener('resize', () => {
  updateScrollProgress();
});

document.addEventListener('mousemove', (event) => {
  const x = (event.clientX / window.innerWidth - 0.5) * 16;
  const y = (event.clientY / window.innerHeight - 0.5) * 16;
  root.style.setProperty('--pointer-x', `${x}px`);
  root.style.setProperty('--pointer-y', `${y}px`);
});

const hero = document.querySelector('.hero');
if (hero) {
  hero.addEventListener('mousemove', (event) => {
    const rect = hero.getBoundingClientRect();
    const x = ((event.clientX - rect.left) / rect.width) * 100;
    const y = ((event.clientY - rect.top) / rect.height) * 100;
    root.style.setProperty('--hero-x', `${x}%`);
    root.style.setProperty('--hero-y', `${y}%`);
  });
}

window.addEventListener('load', () => {
  updateScrollProgress();
  updateTopbar();
  handleHeroParallax();
});

console.log('AdaptiveStudy landing page ready');
