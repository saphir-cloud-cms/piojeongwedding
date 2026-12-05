    const APPS_SCRIPT_URL = 'https://script.google.com/macros/s/AKfycbyIe_u0Ru0QUKM1Yev-l2yDLZAcY1wkpBPRL4g3VPScn-e6X5P0NNU2sC71ikixHQZl/exec';

    const openFormBtn = document.getElementById('openFormBtn');
    const cancelFormBtn = document.getElementById('cancelFormBtn');
    const replyModal = document.getElementById('replyModal');
    const replyForm = document.getElementById('replyForm');
    const entriesFeed = document.getElementById('entriesFeed');
    const formStatus = document.getElementById('formStatus');
    const submitFormBtn = document.getElementById('submitFormBtn');

    // Danh sách thẻ & thuộc tính cho phép khi render HTML của khách
    const ALLOWED_TAGS = new Set([
      'P', 'BR', 'B', 'STRONG', 'I', 'EM', 'U', 'S', 'DEL',
      'SPAN', 'DIV', 'BLOCKQUOTE', 'UL', 'OL', 'LI', 'H4', 'H5', 'HR',
      'IMG', 'A'
    ]);

    const ALLOWED_ATTRS = {
      IMG: new Set(['src', 'alt', 'title', 'width', 'height']),
      A: new Set(['href', 'title', 'target', 'rel']),
      SPAN: new Set(['style']),
      DIV: new Set(['style']),
      P: new Set(['style'])
    };

    function isSafeUrl(url, allowRelative = false) {
      const trimmed = (url || '').trim();
      if (!trimmed) return false;
      if (/^(javascript|data|vbscript):/i.test(trimmed)) return false;
      if (/^https?:\/\//i.test(trimmed)) return true;
      if (allowRelative && /^(\.\/|\.\.\/|\/|images\/)/i.test(trimmed)) return true;
      return false;
    }

    function sanitizeStyle(styleValue) {
      // Chỉ giữ một số thuộc tính căn chỉnh cơ bản, chặn expression/url(javascript:)
      if (!styleValue || /expression|javascript:|url\s*\(/i.test(styleValue)) {
        return '';
      }
      return styleValue
        .split(';')
        .map(part => part.trim())
        .filter(part => /^(text-align|color|font-style|font-weight|margin|padding)\s*:/i.test(part))
        .join('; ');
    }

    function sanitizeHtml(rawHtml) {
      const parser = new DOMParser();
      const doc = parser.parseFromString(rawHtml || '', 'text/html');

      // Xóa hẳn các thẻ nguy hiểm và nội dung bên trong nếu cần
      doc.querySelectorAll('script, style, iframe, object, embed, link, meta, base, form, input, button').forEach(el => el.remove());

      function cleanNode(node) {
        if (node.nodeType === Node.TEXT_NODE) {
          return document.createTextNode(node.textContent);
        }
        if (node.nodeType !== Node.ELEMENT_NODE) {
          return document.createDocumentFragment();
        }

        const tag = node.tagName.toUpperCase();
        const frag = document.createDocumentFragment();

        // Nếu thẻ không nằm trong danh sách cho phép thì giữ phần chữ/con bên trong thay vì làm hỏng layout
        if (!ALLOWED_TAGS.has(tag)) {
          node.childNodes.forEach(child => frag.appendChild(cleanNode(child)));
          return frag;
        }

        const cleanEl = document.createElement(tag.toLowerCase());
        const allowedForTag = ALLOWED_ATTRS[tag] || new Set();

        for (const attr of Array.from(node.attributes)) {
          const name = attr.name.toLowerCase();
          if (name.startsWith('on')) continue; // Chặn mọi sự kiện onclick, onerror, onload...
          if (!allowedForTag.has(name)) continue;

          if (tag === 'IMG' && name === 'src') {
            if (isSafeUrl(attr.value, false)) {
              cleanEl.setAttribute('src', attr.value.trim());
              cleanEl.setAttribute('loading', 'lazy');
            }
          } else if (tag === 'A' && name === 'href') {
            if (isSafeUrl(attr.value, false)) {
              cleanEl.setAttribute('href', attr.value.trim());
              cleanEl.setAttribute('target', '_blank');
              cleanEl.setAttribute('rel', 'noopener noreferrer nofollow');
            }
          } else if (name === 'style') {
            const safeStyle = sanitizeStyle(attr.value);
            if (safeStyle) cleanEl.setAttribute('style', safeStyle);
          } else {
            cleanEl.setAttribute(name, attr.value);
          }
        }

        // Nếu thẻ <img> không có src hợp lệ thì bỏ thẻ
        if (tag === 'IMG' && !cleanEl.getAttribute('src')) {
          return document.createDocumentFragment();
        }

        node.childNodes.forEach(child => cleanEl.appendChild(cleanNode(child)));
        frag.appendChild(cleanEl);
        return frag;
      }

      const container = document.createElement('div');
      doc.body.childNodes.forEach(child => container.appendChild(cleanNode(child)));

      // Bắt lỗi ảnh chết để ẩn icon vỡ ảnh trên giao diện
      container.querySelectorAll('img').forEach(img => {
        img.addEventListener('error', () => {
          img.style.display = 'none';
        });
      });

      return container.innerHTML;
    }

    function createEntryCard(item) {
      const placeholder = document.getElementById('placeholderCard');
      if (placeholder) placeholder.remove();

      const card = document.createElement('div');
      card.className = 'entry-card';

      const nameBlock = document.createElement('div');
      nameBlock.className = 'field-block';
      nameBlock.innerHTML = `<div class="field-label">Qúy danh:</div><div class="transparent-box"></div>`;
      nameBlock.querySelector('.transparent-box').textContent = item.guest_name || '';

      const wishBlock = document.createElement('div');
      wishBlock.className = 'field-block';
      wishBlock.innerHTML = `<div class="field-label">Lời chúc gửi đến cặp đôi:</div><div class="transparent-box"></div>`;
      wishBlock.querySelector('.transparent-box').innerHTML = sanitizeHtml(item.wish_html || '');

      const envBlock = document.createElement('div');
      envBlock.className = 'field-block';
      envBlock.innerHTML = `<div class="field-label">Phong bì mừng cưới:</div><div class="transparent-box"></div>`;
      envBlock.querySelector('.transparent-box').innerHTML = sanitizeHtml(item.envelope_html || '');

      card.append(nameBlock, wishBlock, envBlock);
      return card;
    }

    async function loadEntries() {
      if (!APPS_SCRIPT_URL || APPS_SCRIPT_URL.startsWith('YOUR_')) return;
      try {
        const res = await fetch(APPS_SCRIPT_URL);
        const data = await res.json();
        if (data.ok && Array.isArray(data.items) && data.items.length > 0) {
          entriesFeed.innerHTML = '';
          data.items.forEach(item => {
            entriesFeed.appendChild(createEntryCard(item));
          });
        }
      } catch (err) {
        console.error('Lỗi tải danh sách phúc đáp:', err);
      }
    }

    openFormBtn.addEventListener('click', () => {
      formStatus.textContent = '';
      replyModal.classList.add('active');
      replyModal.setAttribute('aria-hidden', 'false');
      document.getElementById('guestName').focus();
    });

    function closeModal() {
      replyModal.classList.remove('active');
      replyModal.setAttribute('aria-hidden', 'true');
    }

    cancelFormBtn.addEventListener('click', closeModal);
    replyModal.addEventListener('click', (e) => {
      if (e.target === replyModal) closeModal();
    });

    replyForm.addEventListener('submit', async (e) => {
      e.preventDefault();
      const guest_name = document.getElementById('guestName').value.trim();
      const wish_html = document.getElementById('wishHtml').value.trim();
      const envelope_html = document.getElementById('envelopeHtml').value.trim();

      const newItem = { guest_name, wish_html, envelope_html };

      // Render ngay lập tức trên khung trong suốt để khách thấy liền
      entriesFeed.prepend(createEntryCard(newItem));
      replyForm.reset();
      closeModal();

      if (!APPS_SCRIPT_URL || APPS_SCRIPT_URL.startsWith('YOUR_')) return;

      submitFormBtn.disabled = true;
      try {
        await fetch(APPS_SCRIPT_URL, {
          method: 'POST',
          headers: { 'Content-Type': 'text/plain;charset=utf-8' },
          body: JSON.stringify(newItem)
        });
      } catch (err) {
        console.error('Lỗi lưu lên Google Sheet:', err);
      } finally {
        submitFormBtn.disabled = false;
      }
    });

    loadEntries();
