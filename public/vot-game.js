(() => {
  'use strict';

  const VOT_PROFILES = {
    safe: {
      nodes: 10,
      label: 'Safe',
      mults: [1.14, 1.32, 1.54, 1.8, 2.12, 2.5, 2.98, 3.55, 4.25, 5.2],
    },
    classic: {
      nodes: 10,
      label: 'Classic',
      mults: [1.3, 1.78, 2.42, 3.3, 4.55, 6.25, 8.6, 11.9, 16.5, 24.0],
    },
    overdrive: {
      nodes: 8,
      label: 'Overdrive',
      mults: [1.72, 3.15, 5.8, 10.7, 19.8, 36.5, 68.0, 125.0],
    },
  };

  window.initVotGameModule = function initVotGameModule(deps) {
    const {
      state,
      audio,
      fmtMoney,
      showToast,
      openAuthModal,
      openDepositFlow,
      updateUserUI,
      renderHistory,
      renderSidebar,
    } = deps;

    const votState = {
      active: false,
      mode: 'classic',
      nodes: 10,
      currentNode: 0,
      betAmount: 80,
      multiplier: 1.0,
      nextMultiplier: 1.3,
      nodeMultipliers: [...VOT_PROFILES.classic.mults],
      overloadedNode: -1,
      wonVault: false,
      busy: false,
      autoPulsing: false,
      autoTimer: null,
    };

    const dom = {
      arena: document.getElementById('votArena'),
      statusBadge: document.getElementById('votStatusBadge'),
      multReadout: document.getElementById('votMultReadout'),
      reactorRingSvg: document.getElementById('votReactorSvg'),
      nodesGrid: document.getElementById('votNodesGrid'),
      resultSub: document.getElementById('votResultSub'),
      cashoutVal: document.getElementById('votCashoutVal'),
      nextMultVal: document.getElementById('votNextMultVal'),
      modeGroup: document.getElementById('votModeGroup'),
      amountInput: document.getElementById('votAmount'),
      minBtn: document.getElementById('votMinBtn'),
      halfBtn: document.getElementById('votHalfBtn'),
      doubleBtn: document.getElementById('votDoubleBtn'),
      maxBtn: document.getElementById('votMaxBtn'),
      startBtn: document.getElementById('votStartBtn'),
      activeBtns: document.getElementById('votActiveBtns'),
      cashoutBtn: document.getElementById('votCashoutBtn'),
      pulseBtn: document.getElementById('votPulseBtn'),
      autoBtn: document.getElementById('votAutoBtn'),
    };

    if (!dom.arena) return null;

    function stopAutoPulse() {
      votState.autoPulsing = false;
      if (votState.autoTimer) {
        clearTimeout(votState.autoTimer);
        votState.autoTimer = null;
      }
      if (dom.autoBtn) {
        dom.autoBtn.classList.remove('active');
        dom.autoBtn.textContent = 'AUTO';
      }
    }

    function setVotMessage(text, tone = '') {
      if (!dom.resultSub) return;
      dom.resultSub.textContent = text;
      dom.resultSub.classList.remove('is-win', 'is-lose');
      if (tone === 'win') dom.resultSub.classList.add('is-win');
      if (tone === 'lose') dom.resultSub.classList.add('is-lose');
    }

    function renderVotReactor() {
      const prof = VOT_PROFILES[votState.mode] || VOT_PROFILES.classic;
      const total = votState.nodes || prof.nodes;
      const mults = votState.nodeMultipliers?.length ? votState.nodeMultipliers : prof.mults;
      const pct = Math.min(100, Math.round((votState.currentNode / Math.max(1, total)) * 100));

      if (dom.reactorRingSvg) {
        const radius = 84;
        const circumference = 2 * Math.PI * radius;
        const offset = circumference - (pct / 100) * circumference;
        const arcStroke =
          votState.overloadedNode >= 0
            ? '#EF4444'
            : votState.wonVault
              ? '#F5B731'
              : '#22C55E';

        let dotsHtml = '';
        for (let i = 0; i < total; i += 1) {
          const angle = (-Math.PI / 2) + (i / total) * Math.PI * 2;
          const cx = 110 + Math.cos(angle) * 96;
          const cy = 110 + Math.sin(angle) * 96;
          const unlocked = i < votState.currentNode;
          const isCurrent = votState.active && i === votState.currentNode;
          const isOverload = votState.overloadedNode === i;
          const fill = isOverload
            ? '#EF4444'
            : unlocked
              ? '#22C55E'
              : isCurrent
                ? '#F5B731'
                : '#2C322E';
          const r = isCurrent || isOverload ? 6.5 : 5;
          dotsHtml += `<circle cx="${cx.toFixed(1)}" cy="${cy.toFixed(1)}" r="${r}" fill="${fill}" stroke="#0F1112" stroke-width="2" />`;
        }

        dom.reactorRingSvg.innerHTML = `
          <defs>
            <radialGradient id="votCoreGlow" cx="50%" cy="50%" r="50%">
              <stop offset="0%" stop-color="${votState.overloadedNode >= 0 ? '#ef4444' : '#f5b731'}" stop-opacity="0.32" />
              <stop offset="65%" stop-color="#22c55e" stop-opacity="0.12" />
              <stop offset="100%" stop-color="#0f1112" stop-opacity="0" />
            </radialGradient>
          </defs>
          <circle cx="110" cy="110" r="102" fill="url(#votCoreGlow)" />
          <circle cx="110" cy="110" r="${radius}" fill="none" stroke="#262D28" stroke-width="10" />
          <circle
            cx="110"
            cy="110"
            r="${radius}"
            fill="none"
            stroke="${arcStroke}"
            stroke-width="10"
            stroke-linecap="round"
            stroke-dasharray="${circumference.toFixed(1)}"
            stroke-dashoffset="${offset.toFixed(1)}"
            transform="rotate(-90 110 110)"
            style="transition: stroke-dashoffset 0.28s cubic-bezier(0.16, 1, 0.3, 1), stroke 0.2s ease;"
          />
          <circle cx="110" cy="110" r="64" fill="#141816" stroke="#2F3631" stroke-width="2" />
          ${dotsHtml}
        `;
      }

      if (dom.nodesGrid) {
        dom.nodesGrid.innerHTML = Array.from({ length: total }, (_, idx) => {
          const unlocked = idx < votState.currentNode;
          const isNext = votState.active && idx === votState.currentNode;
          const isOver = votState.overloadedNode === idx;
          const m = Number(mults[idx] || 1).toFixed(2);
          const cls = [
            'vot-node-pill',
            unlocked ? 'is-unlocked' : '',
            isNext ? 'is-next' : '',
            isOver ? 'is-overload' : '',
          ]
            .filter(Boolean)
            .join(' ');
          return `
            <button
              type="button"
              class="${cls}"
              data-vot-node="${idx}"
              ${isNext && !votState.busy ? '' : 'disabled'}
            >
              <span class="vot-node-idx">V${idx + 1}</span>
              <strong class="vot-node-mult tabular-nums">${m}x</strong>
            </button>
          `;
        }).join('');

        dom.nodesGrid.querySelectorAll('.vot-node-pill:not(:disabled)').forEach((btn) => {
          btn.addEventListener('click', () => pulseVotNode());
        });
      }
    }

    function updateVotUI() {
      const prof = VOT_PROFILES[votState.mode] || VOT_PROFILES.classic;
      const mults = votState.nodeMultipliers?.length ? votState.nodeMultipliers : prof.mults;
      const payout = votState.active ? Math.round(votState.betAmount * votState.multiplier * 100) / 100 : 0;
      const nextM = mults[votState.currentNode] || mults[mults.length - 1] || 1.3;

      if (dom.multReadout) {
        dom.multReadout.textContent =
          votState.overloadedNode >= 0 ? 'OVERLOAD' : `${Number(votState.multiplier || 1).toFixed(2)}x`;
        dom.multReadout.classList.toggle('is-overload', votState.overloadedNode >= 0);
        dom.multReadout.classList.toggle('is-won', votState.wonVault);
      }

      if (dom.statusBadge) {
        dom.statusBadge.textContent = votState.active
          ? `NODE ${votState.currentNode}/${votState.nodes}`
          : votState.overloadedNode >= 0
            ? 'OVERLOADED'
            : votState.wonVault
              ? 'VAULT MAXED'
              : prof.label.toUpperCase();
      }

      if (dom.cashoutVal) dom.cashoutVal.textContent = fmtMoney(payout, state.currencyMode);
      if (dom.nextMultVal) {
        dom.nextMultVal.textContent =
          votState.active && votState.currentNode >= votState.nodes
            ? 'MAX LOCK'
            : `${Number(nextM).toFixed(2)}x`;
      }

      if (dom.startBtn) {
        dom.startBtn.classList.toggle('hidden', votState.active);
        dom.startBtn.disabled = votState.busy;
        dom.startBtn.textContent = votState.overloadedNode >= 0 || votState.wonVault ? 'RECHARGE VOT' : 'PLAY VOT';
      }

      if (dom.activeBtns) {
        dom.activeBtns.classList.toggle('hidden', !votState.active);
      }

      if (dom.cashoutBtn) {
        dom.cashoutBtn.disabled = !votState.active || votState.currentNode === 0 || votState.busy;
        dom.cashoutBtn.textContent =
          votState.currentNode > 0
            ? `CASH OUT (${fmtMoney(payout, state.currencyMode)})`
            : 'LOCK V1 FIRST';
      }

      if (dom.pulseBtn) {
        dom.pulseBtn.disabled = !votState.active || votState.busy;
        dom.pulseBtn.textContent = `CHARGE V${votState.currentNode + 1} · ${Number(nextM).toFixed(2)}x`;
      }

      if (dom.amountInput) dom.amountInput.disabled = votState.active;
      [dom.minBtn, dom.halfBtn, dom.doubleBtn, dom.maxBtn].forEach((b) => {
        if (b) b.disabled = votState.active;
      });
      dom.arena.querySelectorAll('.vot-chip').forEach((c) => {
        c.disabled = votState.active;
      });
      dom.modeGroup?.querySelectorAll('[data-vot-mode]').forEach((btn) => {
        btn.disabled = votState.active;
        btn.classList.toggle('active', btn.dataset.votMode === votState.mode);
      });

      renderVotReactor();
    }

    async function syncActiveSession() {
      if (!state.token || votState.active) return;
      try {
        const res = await fetch('/api/games/vot/active', {
          headers: { Authorization: `Bearer ${state.token}` },
        });
        if (!res.ok) return;
        const data = await res.json();
        if (!data.active) return;
        const prof = VOT_PROFILES[data.mode] || VOT_PROFILES.classic;
        votState.active = true;
        votState.mode = data.mode || 'classic';
        votState.nodes = Number(data.nodes || prof.nodes);
        votState.currentNode = Number(data.currentNode || 0);
        votState.betAmount = Number(data.betAmount || 80);
        votState.multiplier = Number(data.multiplier || 1.0);
        votState.nextMultiplier = Number(data.nextMultiplier || prof.mults[0]);
        votState.nodeMultipliers = Array.isArray(data.nodeMultipliers) ? data.nodeMultipliers : [...prof.mults];
        votState.overloadedNode = -1;
        votState.wonVault = false;
        if (dom.amountInput) dom.amountInput.value = votState.betAmount;
        setVotMessage(`Resumed VOT Vault at Node ${votState.currentNode}. Charge or Cash Out!`);
        updateVotUI();
      } catch {
        // ignore silent restore error
      }
    }

    function getVotBounds() {
      const cfg = (state.publicSettings?.gamesConfig || []).find((g) => g.id === 'vot-game') || {};
      const minBet = Math.max(1, Number(cfg.minBet ?? 10));
      const maxBet = Math.max(minBet, Number(cfg.maxBet ?? 50000));
      return { minBet, maxBet };
    }

    async function startVotRound() {
      if (!state.token || !state.user) {
        openAuthModal('login');
        return;
      }
      if (votState.busy || votState.active) return;

      const { minBet, maxBet } = getVotBounds();
      const amount = Number(dom.amountInput?.value || 0);
      if (!Number.isFinite(amount) || amount < minBet || amount > maxBet) {
        showToast(`VOT stake must be between ${minBet.toLocaleString()} and ${maxBet.toLocaleString()}.`, true);
        return;
      }

      const avail = state.currencyMode === 'real' ? Number(state.user.realBalance || 0) : Number(state.user.funBalance || 0);
      if (amount > avail) {
        showToast(
          state.currencyMode === 'real'
            ? `Insufficient PKR balance (${fmtMoney(avail, 'real')}). Tap Deposit to add funds.`
            : `Insufficient Fun Credits (${fmtMoney(avail, 'fun')}). Lower your stake.`,
          true
        );
        if (state.currencyMode === 'real' && typeof openDepositFlow === 'function') {
          openDepositFlow();
        }
        return;
      }

      stopAutoPulse();
      votState.busy = true;
      updateVotUI();
      try {
        const res = await fetch('/api/games/vot/start', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${state.token}` },
          body: JSON.stringify({
            amount,
            mode: votState.mode,
            currencyMode: state.currencyMode,
          }),
        });
        const data = await res.json();
        if (!res.ok) {
          if (String(data.error || '').toLowerCase().includes('active vot')) {
            await syncActiveSession();
          }
          showToast(data.error || 'Could not start VOT Vault.', true);
          return;
        }
        const prof = VOT_PROFILES[data.mode] || VOT_PROFILES.classic;
        votState.active = true;
        votState.mode = data.mode || votState.mode;
        votState.nodes = Number(data.nodes || prof.nodes);
        votState.currentNode = 0;
        votState.betAmount = Number(data.betAmount || amount);
        votState.multiplier = 1.0;
        votState.nextMultiplier = Number(data.nextMultiplier || prof.mults[0]);
        votState.nodeMultipliers = Array.isArray(data.nodeMultipliers) ? data.nodeMultipliers : [...prof.mults];
        votState.overloadedNode = -1;
        votState.wonVault = false;
        if (data.user) {
          state.user = data.user;
          updateUserUI();
        }
        audio.playClick();
        setVotMessage('Vault armed! Tap CHARGE V1 or enable AUTO to build multiplier.');
        updateVotUI();
      } catch {
        showToast('Network error starting VOT Vault.', true);
      } finally {
        votState.busy = false;
        updateVotUI();
      }
    }

    async function pulseVotNode() {
      if (!votState.active || votState.busy) return;
      votState.busy = true;
      updateVotUI();
      try {
        const res = await fetch('/api/games/vot/pulse', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${state.token}` },
        });
        const data = await res.json();
        if (!res.ok) {
          stopAutoPulse();
          showToast(data.error || 'VOT pulse failed.', true);
          return;
        }

        if (data.overload) {
          stopAutoPulse();
          votState.active = false;
          votState.multiplier = 0;
          votState.overloadedNode = Number(data.nodeIndex ?? votState.currentNode);
          votState.wonVault = false;
          audio.playCrash();
          setVotMessage(`⚡ Vault Overloaded at Node V${votState.overloadedNode + 1}! Tap RECHARGE VOT.`, 'lose');
        } else {
          votState.currentNode = Number(data.currentNode || votState.currentNode + 1);
          votState.multiplier = Number(data.multiplier || votState.multiplier);
          votState.nextMultiplier = Number(data.nextMultiplier || votState.multiplier);
          if (typeof audio.playVotPulse === 'function') {
            audio.playVotPulse(votState.currentNode);
          } else {
            audio.playClick();
          }
          if (data.completedVault) {
            stopAutoPulse();
            votState.active = false;
            votState.wonVault = true;
            audio.playArcadeWin('vot-game');
            setVotMessage(`🏆 VOT Vault Maxed! +${fmtMoney(data.payout, state.currencyMode)}`, 'win');
            showToast(`VOT Vault Maxed! +${fmtMoney(data.payout, state.currencyMode)}`);
          } else {
            setVotMessage(`Node V${votState.currentNode} Locked (${votState.multiplier.toFixed(2)}x)! Charge next or Cash Out.`, 'win');
          }
        }

        if (Array.isArray(data.votHistory)) state.arcade.votHistory = data.votHistory;
        if (data.user) {
          state.user = data.user;
          updateUserUI();
        }
        updateVotUI();
        renderHistory();
        renderSidebar();

        if (votState.autoPulsing && votState.active) {
          votState.autoTimer = setTimeout(() => {
            if (votState.autoPulsing && votState.active) pulseVotNode();
          }, 480);
        }
      } catch {
        stopAutoPulse();
        showToast('Network error pulsing VOT Vault.', true);
      } finally {
        votState.busy = false;
        updateVotUI();
      }
    }

    async function cashoutVot() {
      if (!votState.active || votState.currentNode === 0 || votState.busy) return;
      stopAutoPulse();
      votState.busy = true;
      updateVotUI();
      try {
        const res = await fetch('/api/games/vot/cashout', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${state.token}` },
        });
        const data = await res.json();
        if (!res.ok) {
          showToast(data.error || 'VOT cashout failed.', true);
          return;
        }
        votState.active = false;
        votState.wonVault = false;
        audio.playArcadeWin('vot-game');
        setVotMessage(`✅ Locked Out at ${Number(data.multiplier).toFixed(2)}x (+${fmtMoney(data.payout, data.currencyMode)})!`, 'win');
        showToast(`VOT Cashout +${fmtMoney(data.payout, data.currencyMode)}`);
        if (Array.isArray(data.votHistory)) state.arcade.votHistory = data.votHistory;
        if (data.user) {
          state.user = data.user;
          updateUserUI();
        }
        updateVotUI();
        renderHistory();
        renderSidebar();
      } catch {
        showToast('Network error cashing out VOT.', true);
      } finally {
        votState.busy = false;
        updateVotUI();
      }
    }

    function adjustBet(kind) {
      if (!dom.amountInput || votState.active) return;
      const { minBet, maxBet } = getVotBounds();
      const bal = state.user
        ? Number(state.currencyMode === 'real' ? state.user.realBalance : state.user.funBalance) || 0
        : maxBet;
      const cur = Math.max(minBet, Math.min(maxBet, Number(dom.amountInput.value || 80)));
      let next = cur;
      if (kind === 'min') next = minBet;
      else if (kind === 'half') next = Math.max(minBet, Math.floor(cur / 2));
      else if (kind === 'double') next = Math.min(maxBet, Math.round(cur * 2));
      else if (kind === 'max') next = Math.max(minBet, Math.min(maxBet, Math.floor(bal)));
      dom.amountInput.value = next;
    }

    dom.modeGroup?.querySelectorAll('[data-vot-mode]').forEach((btn) => {
      btn.addEventListener('click', () => {
        if (votState.active) return;
        const m = btn.dataset.votMode || 'classic';
        const prof = VOT_PROFILES[m] || VOT_PROFILES.classic;
        votState.mode = m;
        votState.nodes = prof.nodes;
        votState.currentNode = 0;
        votState.multiplier = 1.0;
        votState.nextMultiplier = prof.mults[0];
        votState.nodeMultipliers = [...prof.mults];
        votState.overloadedNode = -1;
        votState.wonVault = false;
        setVotMessage(`VOT ${prof.label} Mode armed. Tap PLAY VOT to begin!`);
        updateVotUI();
      });
    });

    dom.minBtn?.addEventListener('click', () => adjustBet('min'));
    dom.halfBtn?.addEventListener('click', () => adjustBet('half'));
    dom.doubleBtn?.addEventListener('click', () => adjustBet('double'));
    dom.maxBtn?.addEventListener('click', () => adjustBet('max'));

    dom.arena.querySelectorAll('.vot-chip').forEach((chip) => {
      chip.addEventListener('click', () => {
        if (dom.amountInput && !votState.active) {
          dom.amountInput.value = chip.dataset.amt;
        }
      });
    });

    dom.startBtn?.addEventListener('click', startVotRound);
    dom.pulseBtn?.addEventListener('click', pulseVotNode);
    dom.cashoutBtn?.addEventListener('click', cashoutVot);
    dom.autoBtn?.addEventListener('click', () => {
      if (!votState.active) return;
      if (votState.autoPulsing) {
        stopAutoPulse();
      } else {
        votState.autoPulsing = true;
        dom.autoBtn.classList.add('active');
        dom.autoBtn.textContent = 'STOP';
        pulseVotNode();
      }
    });

    updateVotUI();

    return {
      onOpen() {
        updateVotUI();
        syncActiveSession();
      },
      onClose() {
        stopAutoPulse();
      },
    };
  };
})();
