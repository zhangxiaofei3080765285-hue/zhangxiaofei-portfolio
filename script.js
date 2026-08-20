const projects = {
  rating: { title: 'App 评分提升项目', range: [1, 12] },
  game: { title: 'Codex 制作小游戏项目', range: [13, 19] },
  goods: { title: '学习好物优化项目', range: [20, 21] },
  search: { title: '扫码搜书项目', range: [22, 24] }
};

const modal = document.querySelector('#preview-modal');
const modalFrame = document.querySelector('#modal-frame');
const modalTitle = document.querySelector('#modal-title');
const modalOpen = document.querySelector('#modal-open');
const surpriseModal = document.querySelector('#surprise-modal');
const surpriseTrigger = document.querySelector('.surprise-trigger');
const surpriseClose = document.querySelector('.surprise-close');

function openPreview(src, title) {
  modalFrame.src = src;
  modalTitle.textContent = title;
  modalOpen.href = src;
  modal.showModal();
  document.body.style.overflow = 'hidden';
}

function closePreview() {
  modal.close();
  modalFrame.src = 'about:blank';
  document.body.style.overflow = '';
}

document.querySelector('#modal-close').addEventListener('click', closePreview);
modal.addEventListener('click', event => {
  if (event.target === modal) closePreview();
});
modal.addEventListener('cancel', event => {
  event.preventDefault();
  closePreview();
});

if (surpriseModal && surpriseTrigger && surpriseClose) {
  surpriseTrigger.addEventListener('click', () => surpriseModal.showModal());
  surpriseClose.addEventListener('click', () => surpriseModal.close());
  surpriseModal.addEventListener('click', event => {
    if (event.target === surpriseModal) surpriseModal.close();
  });
}

document.addEventListener('click', event => {
  const opener = event.target.closest('.open-preview');
  if (opener) openPreview(opener.dataset.src, opener.dataset.title || '作品预览');
});

document.querySelectorAll('.prototype-tabs button').forEach(button => {
  button.addEventListener('click', () => {
    document.querySelectorAll('.prototype-tabs button').forEach(item => item.classList.remove('active'));
    button.classList.add('active');
    const preview = document.querySelector('.browser-preview');
    preview.dataset.src = button.dataset.prototype;
    preview.dataset.title = `小猿搜题官网 · ${button.dataset.label}原型`;
    preview.querySelector('iframe').src = button.dataset.prototype;
  });
});

const projectMenu = document.querySelector('.project-menu');
const projectTrigger = document.querySelector('.project-trigger');
if (projectMenu && projectTrigger) {
  projectTrigger.addEventListener('click', event => {
    if (window.matchMedia('(max-width: 900px)').matches) {
      event.preventDefault();
      projectMenu.classList.toggle('menu-open');
    }
  });
  projectMenu.querySelectorAll('.project-dropdown a').forEach(link => {
    link.addEventListener('click', () => projectMenu.classList.remove('menu-open'));
  });
  document.addEventListener('click', event => {
    if (!projectMenu.contains(event.target)) projectMenu.classList.remove('menu-open');
  });
}

function projectFor(index) {
  return Object.entries(projects).find(([, value]) => index >= value.range[0] && index <= value.range[1])?.[0];
}

function formatSize(bytes) {
  if (bytes >= 1024 * 1024) return `${(bytes / 1024 / 1024).toFixed(bytes > 10 * 1024 * 1024 ? 0 : 1)} MB`;
  return `${Math.ceil(bytes / 1024)} KB`;
}

function typeFor(name) {
  const extension = name.split('.').pop().toUpperCase();
  return ({ XLSX: 'DATA', DOCX: 'PRD', HTML: 'PROTOTYPE', PDF: 'PRD', PNG: 'GUIDE', MD: 'DOCS', JS: 'CODE', CSS: 'CODE', SQL: 'DATABASE' })[extension] || extension;
}

function renderShelf(key, items) {
  const host = document.querySelector(`.file-shelf[data-project="${key}"]`);
  if (!host) return;
  const title = projects[key].title;
  host.innerHTML = `<div class="shelf-head"><h3>项目文件</h3><span>${String(items.length).padStart(2, '0')} FILES · ${title}</span></div><div class="shelf-files">${items.map(item => `
    <div class="shelf-file"><i>${String(item.index).padStart(2, '0')}</i><strong title="${item.relative}">${item.name}</strong><button class="open-preview" data-src="${item.preview}" data-title="${item.name}" aria-label="预览 ${item.name}">↗</button></div>`).join('')}</div>`;
}

function renderArchive(items, filter = 'all') {
  const host = document.querySelector('#archive-list');
  const filtered = filter === 'all' ? items : items.filter(item => projectFor(item.index) === filter);
  host.innerHTML = filtered.map(item => {
    const project = projects[projectFor(item.index)];
    return `<div class="archive-item" data-project="${projectFor(item.index)}"><span>${String(item.index).padStart(2, '0')}</span><strong>${item.name}</strong><small title="${item.relative}">${project.title}</small><em>${typeFor(item.name)} · ${formatSize(item.size)}</em><div class="archive-actions"><button class="open-preview" data-src="${item.preview}" data-title="${item.name}">预览</button><a href="${item.file}" target="_blank" rel="noopener">原文件 ↗</a></div></div>`;
  }).join('');
}

function initializeFiles(items) {
    Object.keys(projects).forEach(key => renderShelf(key, items.filter(item => projectFor(item.index) === key)));
    renderArchive(items);
    document.querySelectorAll('.archive-filter button').forEach(button => {
      button.addEventListener('click', () => {
        document.querySelectorAll('.archive-filter button').forEach(item => item.classList.remove('active'));
        button.classList.add('active');
        renderArchive(items, button.dataset.filter);
      });
    });
}

if (window.PORTFOLIO_FILES) {
  initializeFiles(window.PORTFOLIO_FILES);
} else {
  fetch('assets/manifest.json').then(response => response.json()).then(initializeFiles).catch(() => {
    document.querySelector('#archive-list').innerHTML = '<p>文件清单加载失败，请刷新页面后重试。</p>';
  });
}

if ('IntersectionObserver' in window) {
  const revealObserver = new IntersectionObserver(entries => {
    entries.forEach(entry => {
      if (entry.isIntersecting) {
        entry.target.classList.add('visible');
        revealObserver.unobserve(entry.target);
      }
    });
  }, { threshold: 0.08 });
  document.querySelectorAll('.reveal').forEach(element => {
    if (element instanceof Element) revealObserver.observe(element);
  });
} else {
  document.querySelectorAll('.reveal').forEach(element => element.classList.add('visible'));
}
