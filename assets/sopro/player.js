(() => {
  const assets = new URL(".", document.currentScript.src);
  const audios = [...document.querySelectorAll("audio")];
  const compare = document.querySelector("#compare");
  const pt = document.documentElement.lang === "pt-BR";
  const decimal = value => value.toFixed(2).replace(".", pt ? "," : ".");
  const semitones = value => {
    if (pt) return decimal(value) + (value <= 1 ? " semitom" : " semitons");
    return decimal(value) + (value === 1 ? " semitone" : " semitones");
  };
  const labels = ["A", "B"];
  const moods = Math.random() < .5 ? ["triste", "alegre"] : ["alegre", "triste"];

  // Keep the native controls until the waveform data is available.
  for (const audio of audios) {
    audio.addEventListener("play", () => {
      for (const other of audios) {
        if (other !== audio) other.pause();
      }
    });
  }
  if (compare) {
    const choices = compare.querySelector(".guess");
    const answer = compare.querySelector(".answer");
    const plot = compare.querySelector(".pitch-plot");
    const pitchData = fetch(new URL("audio/f0.json", assets))
      .then(response => response.json()).catch(() => null);
    const names = pt ? moods : moods.map(mood => mood === "triste" ? "sad" : "happy");

    // Praat sampled every 10 ms. A zero indicates an unvoiced frame.
    function revealPitch(data) {
      if (!data || !choices.hidden) return;
      const pair = [...compare.querySelectorAll("audio")].map(audio =>
        data[new URL(audio.src).pathname.split("/").pop()]);
      if (pair.some(track => !track)) return;
      const legend = plot.querySelectorAll(".pitch-legend span");
      const traces = plot.querySelectorAll(".trace");
      pair.forEach(({start, hz, median}, i) => {
        let line = "";
        hz.forEach((value, frame) => {
          if (!value) return;
          const x = (start + frame * .01) * 300;
          line += (hz[frame - 1] ? "L" : "M") + x.toFixed(2) + " " + (320 - value);
        });
        traces[i].setAttribute("d", line);
        legend[i].textContent = labels[i] + " · " + names[i] + " · " + decimal(median) + " Hz";
      });
      const delta = Math.abs(12 * Math.log2(pair[0].median / pair[1].median));
      plot.querySelector(".pitch-info").textContent = pt
        ? "As medianas de F0 diferem em " + semitones(delta) + "."
        : "The median pitches are " + semitones(delta) + " apart.";
      plot.hidden = false;
    }
    function loadPair() {
      plot.hidden = true;
      const voice = compare.querySelector('[name="voice"]:checked').value;
      const version = compare.querySelector('[name="version"]:checked').value;
      compare.querySelectorAll("audio").forEach((audio, i) => {
        audio.pause();
        audio.src = new URL("audio/" + [voice, version, moods[i]].join("-") + ".wav", assets);
        audio.load();
      });
      answer.textContent = "";
      choices.hidden = false;
    }
    compare.addEventListener("change", e => {
      if (e.target.type === "radio") loadPair();
    });
    for (const button of choices.querySelectorAll("button")) {
      button.onclick = () => {
        const correct = button.value === labels[moods.indexOf("triste")];
        choices.hidden = true;
        pitchData.then(revealPitch);
        answer.textContent = pt
          ? (correct ? "acertou :)" : "quase hehe") + " A era " + names[0] + " e B era " + names[1] + "."
          : (correct ? "you got it :)" : "close!") + " A was " + names[0] + " and B was " + names[1] + ".";
      };
    }
    loadPair();
    compare.querySelector(".switches").hidden = false;
  }

  const slider = document.querySelector("#limit");
  if (slider) {
    const tweak = slider.closest(".tweak");
    function recalculate() {
      const limit = Number(slider.value);
      const high = Math.min(10.10, limit);
      const low = Math.min(2.35, limit);
      const gap = high - low;
      document.querySelector("#bound").textContent = (-limit) + ", " + limit;
      document.querySelector("#clipped").textContent = high.toFixed(2) + ", " + low.toFixed(2);
      tweak.querySelector("output").textContent = "Δ " + semitones(gap);
    }
    slider.oninput = recalculate;
    tweak.querySelector("button").onclick = () => {
      slider.value = 3;
      recalculate();
    };
    tweak.hidden = false;
    recalculate();
  }

  function enhance(audio, data) {
    const name = audio.getAttribute("aria-label");
    const player = document.createElement("div");
    player.className = "player";
    player.innerHTML = `
      <button type="button" class="play"></button>
      <div class="wave">
        <svg viewBox="0 0 480 50" preserveAspectRatio="none" aria-hidden="true">
          <path fill="none" stroke-width="2.8" stroke-linecap="round"/>
        </svg>
        <input type="range" min="0" max="1000" step="1" value="0" disabled>
      </div>
      <span class="duration">…</span>`;
    const play = player.querySelector(".play");
    const seek = player.querySelector("input");
    const duration = player.querySelector(".duration");
    const svg = player.querySelector("svg");
    const wave = player.querySelector(".wave");
    const fill = svg.cloneNode(true);
    svg.after(fill);
    seek.setAttribute("aria-label", (pt ? "Posição do áudio " : "Playback position for ") + name);
    function update() {
      const length = audio.duration;
      const ready = Number.isFinite(length) && length > 0;
      const pos = ready ? audio.currentTime / length : 0;
      const playing = !audio.paused && !audio.ended;
      play.classList.toggle("playing", playing);
      play.setAttribute("aria-label", (playing ? (pt ? "Pausar " : "Pause ") : (pt ? "Ouvir " : "Play ")) + name);
      duration.textContent = ready ? decimal(playing ? audio.currentTime : length) + "s" : "…";
      wave.style.setProperty("--position", pos * 100 + "%");
      seek.disabled = !ready;
      seek.value = pos * 1000;
      seek.setAttribute("aria-valuetext", Math.round(pos * 100) + "%");
    }
    function draw() {
      const src = new URL(audio.src);
      const peaks = data[src.pathname.split("/").pop()];
      if (!peaks) return fallback();
      const path = peaks.map((value, i) => {
        const y = Math.max(.5, value * .23);
        return "M" + (4 * i + 2) + " " + (25 - y) + "v" + (2 * y);
      }).join("");
      for (const node of player.querySelectorAll("path")) node.setAttribute("d", path);
      update();
    }
    function fallback() {
      player.hidden = true;
      audio.controls = true;
    }
    audio.after(player);
    play.onclick = () => {
      if (!audio.paused) audio.pause();
      else audio.play().catch(err => { if (err.name !== "AbortError") fallback(); });
    };
    seek.oninput = () => { audio.currentTime = audio.duration * Number(seek.value) / 1000; };
    for (const event of ["loadedmetadata", "durationchange", "timeupdate", "play", "pause", "ended", "seeked"]) {
      audio.addEventListener(event, update);
    }
    audio.addEventListener("loadstart", draw);
    audio.addEventListener("error", fallback);
    audio.controls = false;
    audio.preload = "metadata";
    draw();
  }
  fetch(new URL("audio/ondas.json", assets)).then(r => r.json()).then(data => {
    for (const audio of audios) enhance(audio, data);
  }).catch(() => { /* Offline copies can use the native players. */ });
})();
