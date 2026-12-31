// O orb da tela de entrada do console: a mesma materia do orb do painel, sem o
// que la e operacao (os nos das janelas, a rede, os pulsos dos eventos).
//
// Os dois shaders abaixo (plasma e casca) sao COPIAS do painel.html, e ha teste
// reprovando quem mexer num lado so. Nao foi extraido pra um arquivo comum porque
// o painel fica no ar o dia inteiro num servidor que nao recarrega: um import
// novo la quebraria a tela ate alguem reiniciar a 8770.
//
// Carregado sob demanda, so por quem esta na tela de entrada: quem ja entrou nao
// paga os 637 KB do Three.js nem o WebGL, na MESMA maquina que dirige o Chrome.
import * as THREE from '/vendor/three.module.min.js';

const COR_REPOUSO = new THREE.Color(124 / 255, 58 / 255, 190 / 255);
const COR_CIANO = new THREE.Color(0x22d3ee);
const COR_BRANCO = new THREE.Color(0xf0fdff);
const QUADROS_POR_SEGUNDO = 30;

// Preto, e de proposito: no painel estas duas cores chegam vazias ao shader (um
// Vector3 copiando de um Color), e e isso que desenha o disco escuro do orb. A
// luz vem do nucleo e dos focos, nao do plasma. Com a cor de verdade ele estoura
// em branco - foi o que a primeira versao desta tela mostrou.
const semCor = () => ({ value: new THREE.Vector3(0, 0, 0) });

function texturaRadial() {
  const c = document.createElement('canvas');
  c.width = c.height = 96;
  const ctx = c.getContext('2d');
  const g = ctx.createRadialGradient(48, 48, 0, 48, 48, 48);
  g.addColorStop(0, 'rgba(255,255,255,1)');
  g.addColorStop(.16, 'rgba(255,255,255,.9)');
  g.addColorStop(.48, 'rgba(255,255,255,.18)');
  g.addColorStop(1, 'rgba(255,255,255,0)');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, 96, 96);
  return new THREE.CanvasTexture(c);
}

// Devolve {pulsar, parar}, ou null sem WebGL: quem chamou desenha o orb de CSS.
export function ligarOrb(canvas) {
  const telaCompacta = matchMedia('(max-width: 860px)').matches;
  const semMovimento = matchMedia('(prefers-reduced-motion: reduce)').matches;
  const palco = canvas.parentElement;

  let renderizador;
  try {
    renderizador = new THREE.WebGLRenderer({ canvas, alpha: true, antialias: true });
  } catch (e) {
    return null;
  }
  renderizador.setClearColor(0x000000, 0);
  renderizador.outputColorSpace = THREE.SRGBColorSpace;
  renderizador.toneMapping = THREE.ACESFilmicToneMapping;
  renderizador.toneMappingExposure = 1.18;
  renderizador.setPixelRatio(Math.min(window.devicePixelRatio || 1, telaCompacta ? 1.5 : 2));

  const cena = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera(45, 1, 0.1, 100);
  camera.position.z = 2.75;

  // Menos passos em tela compacta: a forma e a mesma, e o celular nao paga o
  // custo do desktop. Mesma conta do painel.
  const PASSOS_VOLUME = telaCompacta ? 10 : 16;
  const geometriaPlasma = new THREE.SphereGeometry(.72, telaCompacta ? 48 : 72, telaCompacta ? 32 : 52);
  const materialPlasma = new THREE.ShaderMaterial({
    uniforms: {
      tempo: { value: 0 }, pulso: { value: 0 }, atividade: { value: 0 }, parado: { value: 0 },
      corBase: semCor(), corEnergia: semCor(),
    },
    vertexShader: `
    varying vec3 vLocal, vMundo;
    varying vec3 vNormalMundo;
    void main() {
      vLocal = position;
      vec4 mundo = modelMatrix * vec4(position, 1.0);
      vMundo = mundo.xyz;
      vNormalMundo = normalize(mat3(modelMatrix) * normal);
      gl_Position = projectionMatrix * viewMatrix * mundo;
    }`,
    fragmentShader: `
    uniform float tempo, pulso, atividade, parado;
    uniform vec3 corBase, corEnergia;
    varying vec3 vLocal, vMundo, vNormalMundo;

    float hash31(vec3 p) {
      p = fract(p * .1031);
      p += dot(p, p.yzx + 33.33);
      return fract((p.x + p.y) * p.z);
    }
    float ruido(vec3 p) {
      vec3 i = floor(p), f = fract(p);
      f = f * f * (3.0 - 2.0 * f);
      return mix(
        mix(mix(hash31(i), hash31(i + vec3(1,0,0)), f.x),
            mix(hash31(i + vec3(0,1,0)), hash31(i + vec3(1,1,0)), f.x), f.y),
        mix(mix(hash31(i + vec3(0,0,1)), hash31(i + vec3(1,0,1)), f.x),
            mix(hash31(i + vec3(0,1,1)), hash31(i + vec3(1,1,1)), f.x), f.y), f.z);
    }
    float fbm(vec3 p) {
      float soma = 0.0, peso = .56;
      for (int i = 0; i < 3; i++) {
        soma += ruido(p) * peso;
        p = p * 2.03 + vec3(13.1, 7.7, 5.3);
        peso *= .48;
      }
      return soma;
    }
    void main() {
      vec3 raio = normalize(vMundo - cameraPosition);
      float percurso = max(.02, -2.0 * dot(vLocal, raio));
      vec3 acumulada = vec3(0.0);
      float densidadeTotal = 0.0;
      for (int i = 0; i < ${PASSOS_VOLUME}; i++) {
        float passo = (float(i) + .5) / float(${PASSOS_VOLUME});
        vec3 p = vLocal + raio * percurso * passo;
        float r = length(p) / .72;
        float giro = tempo * (.11 + atividade * .09);
        mat2 rot = mat2(cos(giro), -sin(giro), sin(giro), cos(giro));
        p.xz = rot * p.xz;
        float campo = fbm(p * 4.1 + vec3(tempo * .10, -tempo * .075, tempo * .055));
        float fino = fbm(p * 8.4 - vec3(tempo * .16, 0.0, tempo * .09));
        float filamento = pow(smoothstep(.31, .69, campo * .72 + fino * .48), 1.75);
        float nucleo = pow(max(0.0, 1.0 - r), 1.35);
        float onda = exp(-22.0 * abs(r - fract(tempo * .32) * .78)) * pulso;
        float d = (filamento * .78 + nucleo * .36 + onda * .7) * (1.0 - r * .38);
        d *= (1.0 - densidadeTotal * .68);
        vec3 cor = mix(corBase * .82, corEnergia * 1.62,
                       clamp(fino * .8 + nucleo * .45 + pulso * .4, 0.0, 1.0));
        acumulada += cor * d * (.34 + atividade * .075);
        densidadeTotal += d * .13;
      }
      float fresnel = pow(1.0 - max(0.0, dot(normalize(vNormalMundo),
                                             normalize(cameraPosition - vMundo))), 2.0);
      acumulada += mix(corBase, corEnergia, .46) * fresnel * (.08 + pulso * .12);
      float alfa = clamp(densidadeTotal * (1.72 + atividade * .24) + fresnel * .08,
                         0.16, .94) * (1.0 - parado * .58);
      gl_FragColor = vec4(acumulada * 2.22, alfa);
    }`,
    transparent: true, depthWrite: false, depthTest: true,
    blending: THREE.AdditiveBlending, side: THREE.FrontSide,
  });
  const volumeSombra = new THREE.Mesh(geometriaPlasma, new THREE.MeshBasicMaterial({
    color: 0x020106, transparent: true, opacity: .06, side: THREE.BackSide, depthWrite: false, depthTest: true,
  }));
  volumeSombra.renderOrder = 1;
  cena.add(volumeSombra);
  const plasma = new THREE.Mesh(geometriaPlasma, materialPlasma);
  plasma.renderOrder = 2;
  cena.add(plasma);

  const materialCasca = new THREE.ShaderMaterial({
    uniforms: {
      tempo: { value: 0 }, pulso: { value: 0 }, parado: { value: 0 },
      corBase: semCor(), corEnergia: semCor(),
    },
    vertexShader: `
    varying vec3 vMundo, vNormalMundo, vLocal;
    void main() {
      vLocal = position;
      vec4 mundo = modelMatrix * vec4(position, 1.0);
      vMundo = mundo.xyz;
      vNormalMundo = normalize(mat3(modelMatrix) * normal);
      gl_Position = projectionMatrix * viewMatrix * mundo;
    }`,
    fragmentShader: `
    uniform float tempo, pulso, parado;
    uniform vec3 corBase, corEnergia;
    varying vec3 vMundo, vNormalMundo, vLocal;
    void main() {
      vec3 n = normalize(vNormalMundo);
      vec3 vista = normalize(cameraPosition - vMundo);
      float ndv = max(0.0, dot(n, vista));
      float fresnel = pow(1.0 - ndv, 3.15);
      vec3 luz1 = normalize(vec3(-.55, .72, 1.0));
      vec3 luz2 = normalize(vec3(.8, -.25, .55));
      float brilho1 = pow(max(0.0, dot(reflect(-luz1, n), vista)), 72.0);
      float brilho2 = pow(max(0.0, dot(reflect(-luz2, n), vista)), 46.0);
      float filme = .5 + .5 * sin(fresnel * 26.0 + vLocal.y * 11.0 - tempo * .18);
      vec3 borda = mix(corBase, corEnergia, .42 + filme * .28);
      float reflexoSuave = pow(max(0.0, dot(reflect(-luz1, n), vista)), 8.0);
      vec3 cor = borda * fresnel * (1.08 + pulso * .48)
               + vec3(.82, .95, 1.0) * brilho1 * .92
               + corEnergia * brilho2 * .52
               + mix(corBase, corEnergia, .5) * reflexoSuave * .10;
      float alfa = (.03 + fresnel * .44 + brilho1 * .38 + brilho2 * .22
                    + reflexoSuave * .035)
                 * (1.0 - parado * .46);
      gl_FragColor = vec4(cor, alfa);
    }`,
    transparent: true, depthWrite: false, depthTest: true,
    blending: THREE.AdditiveBlending, side: THREE.FrontSide,
  });
  const casca = new THREE.Mesh(new THREE.SphereGeometry(.79, telaCompacta ? 48 : 80, telaCompacta ? 32 : 56), materialCasca);
  casca.renderOrder = 3;
  cena.add(casca);

  // Daqui pra baixo, os mesmos valores do orb do painel em repouso.
  const luz = { transparent: true, depthWrite: false, blending: THREE.AdditiveBlending };
  const campos = [
    new THREE.Mesh(new THREE.TorusKnotGeometry(.82, .0045, 160, 5, 2, 3), new THREE.MeshBasicMaterial({ ...luz, color: COR_CIANO, opacity: .10 })),
    new THREE.Mesh(new THREE.TorusKnotGeometry(.86, .0035, 150, 4, 3, 2), new THREE.MeshBasicMaterial({ ...luz, color: 0xb026ff, opacity: .07 })),
  ];
  campos[0].rotation.set(.42, .18, -.24);
  campos[1].rotation.set(-.32, .46, .28);
  cena.add(...campos);

  const filamentos = new THREE.Group();
  const TOTAL_FILAMENTOS = telaCompacta ? 4 : 8;
  for (let i = 0; i < TOTAL_FILAMENTOS; i++) {
    const pontos = [];
    const totalPontos = telaCompacta ? 18 : 26;
    for (let j = 0; j < totalPontos; j++) {
      const a = j / totalPontos * Math.PI * 2;
      const latitude = Math.sin(a * (2 + i % 3) + i * 1.37) * (.20 + (i % 2) * .045);
      const raio = .49 + Math.sin(a * 3 + i * .83) * .075;
      pontos.push(new THREE.Vector3(Math.cos(a) * Math.cos(latitude) * raio, Math.sin(latitude) * raio * 1.65,
                                    Math.sin(a) * Math.cos(latitude) * raio));
    }
    const fio = new THREE.Mesh(
      new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pontos, true, 'catmullrom', .45), telaCompacta ? 54 : 96, i % 3 === 0 ? .006 : .0038, 4, true),
      new THREE.MeshBasicMaterial({ ...luz, color: i % 3 === 0 ? 0x78f3ff : i % 3 === 1 ? 0xb026ff : 0xf3eaff, opacity: (i % 3 === 0 ? .28 : .17) * .86 }));
    fio.rotation.set(i * .47, i * .71, i * .29);
    filamentos.add(fio);
  }
  cena.add(filamentos);

  const aneis = new THREE.Group();
  for (let i = 0; i < 3; i++) {
    const anel = new THREE.Mesh(
      new THREE.TorusGeometry(.84 + i * .075, .0045 - i * .0007, 6, 150),
      new THREE.MeshBasicMaterial({ ...luz, color: i === 1 ? 0xb026ff : 0x22d3ee, opacity: i === 1 ? .15 : .22 }));
    anel.rotation.set(.48 + i * .71, .20 + i * .46, -.32 + i * .57);
    aneis.add(anel);
  }
  cena.add(aneis);

  const TOTAL_NUCLEO = telaCompacta ? 480 : 920;
  const posNucleo = new Float32Array(TOTAL_NUCLEO * 3);
  for (let i = 0; i < TOTAL_NUCLEO; i++) {
    const z = Math.random() * 2 - 1;
    const ang = Math.random() * Math.PI * 2;
    const raio = Math.cbrt(Math.random()) * 0.53;
    const plano = Math.sqrt(1 - z * z) * raio;
    posNucleo[i * 3] = Math.cos(ang) * plano;
    posNucleo[i * 3 + 1] = Math.sin(ang) * plano;
    posNucleo[i * 3 + 2] = z * raio;
  }
  const geoNucleo = new THREE.BufferGeometry();
  geoNucleo.setAttribute('position', new THREE.BufferAttribute(posNucleo, 3));
  const nucleo = new THREE.Points(geoNucleo, new THREE.PointsMaterial({
    ...luz, color: COR_REPOUSO, size: .017, opacity: .34, sizeAttenuation: true,
  }));
  cena.add(nucleo);

  const gaiola = new THREE.Mesh(new THREE.IcosahedronGeometry(.66, 3), new THREE.MeshBasicMaterial({
    ...luz, color: COR_REPOUSO, wireframe: true, opacity: .026,
  }));
  cena.add(gaiola);

  const texturaLuz = texturaRadial();
  function foco(cor, opacidade, escalaX, escalaY, x, y, z, ordem) {
    const s = new THREE.Sprite(new THREE.SpriteMaterial({ ...luz, map: texturaLuz, color: cor, opacity: opacidade, depthTest: false }));
    s.scale.set(escalaX, escalaY, 1);
    s.position.set(x, y, z);
    if (ordem) s.renderOrder = ordem;
    cena.add(s);
    return s;
  }
  const atmosfera = foco(COR_REPOUSO, .11, 2.05, 2.05, 0, 0, -.16);
  const atmosferaInterna = foco(COR_CIANO, .17, 1.12, 1.12, 0, 0, .12, 5);
  const nucleoCor = foco(COR_REPOUSO, .25, .92, .92, 0, 0, .08, 6);
  const nucleoBranco = foco(COR_BRANCO, .38, .48, .48, 0, 0, .18, 7);
  foco(0xffffff, .26, .28, .17, -.29, .31, .58, 8);    // o reflexo no vidro

  const focosInternos = new THREE.Group();
  for (const [x, y, z, escala] of [[-.24, .18, .20, .24], [.27, -.10, .08, .18], [.08, .30, -.12, .13]]) {
    const s = new THREE.Sprite(new THREE.SpriteMaterial({ ...luz, map: texturaLuz, color: COR_CIANO, opacity: .16, depthTest: false }));
    s.position.set(x, y, z);
    s.scale.set(escala, escala, 1);
    focosInternos.add(s);
  }
  cena.add(focosInternos);

  // O canvas nasce antes do layout e muda com a tela: quem mede e o observador,
  // e nao uma leitura unica na carga, que daria um canvas 0x0.
  function medir() {
    const w = palco.clientWidth, h = palco.clientHeight;
    if (!w || !h) return false;
    renderizador.setSize(w, h, false);
    camera.aspect = w / h;
    camera.updateProjectionMatrix();
    return true;
  }

  let pulso = 0, alvoX = 0, alvoY = 0, atualX = 0, atualY = 0, quadro = 0, ultimo = 0;
  const inicio = performance.now();

  function desenhar(seg) {
    materialPlasma.uniforms.tempo.value = seg;
    materialPlasma.uniforms.pulso.value = pulso;
    materialCasca.uniforms.tempo.value = seg;
    materialCasca.uniforms.pulso.value = pulso;
    atualX += (alvoX - atualX) * .05;
    atualY += (alvoY - atualY) * .05;
    camera.position.x = atualX;
    camera.position.y = atualY;
    camera.lookAt(0, 0, 0);
    renderizador.render(cena, camera);
  }

  function animar(agora) {
    quadro = requestAnimationFrame(animar);
    // nada e desenhado com a aba escondida, e o teto fica abaixo do painel: esta
    // tela pode ficar aberta o dia todo numa maquina que dirige o Chrome
    if (document.hidden || agora - ultimo < 1000 / QUADROS_POR_SEGUNDO) return;
    ultimo = agora;
    const seg = (agora - inicio) / 1000;
    pulso *= .96;
    // o dobro do passo do painel: la sao 60 quadros, aqui sao 30
    plasma.rotation.y += .0022;
    plasma.rotation.x = Math.sin(seg * .19) * .13;
    plasma.scale.setScalar(1 + Math.sin(seg * .72) * .012 + pulso * .045);
    casca.rotation.y -= .0014;
    casca.rotation.z = Math.sin(seg * .14) * .08;
    campos[0].rotation.y += .0024;
    campos[0].rotation.z -= .0018;
    campos[1].rotation.x -= .0016;
    campos[1].rotation.z += .0022;
    filamentos.rotation.y += .0024;
    filamentos.rotation.x = Math.sin(seg * .21) * .18;
    filamentos.rotation.z -= .0011;
    aneis.rotation.y -= .0016;
    aneis.rotation.z += .0011;
    aneis.scale.setScalar(1 + pulso * .085);
    atmosfera.material.opacity = .11 + pulso * .10;
    atmosfera.scale.setScalar(2.02 + Math.sin(seg * .68) * .025 + pulso * .12);
    atmosferaInterna.material.opacity = .17 + pulso * .20;
    atmosferaInterna.scale.setScalar(1.08 + Math.sin(seg * 1.13) * .035 + pulso * .10);
    nucleoCor.material.opacity = .25 + pulso * .26;
    nucleoCor.scale.setScalar(.86 + Math.sin(seg * .82) * .045 + pulso * .16);
    nucleoBranco.material.opacity = .38 + pulso * .34;
    nucleoBranco.scale.setScalar(.44 + Math.sin(seg * 1.26) * .025 + pulso * .12);
    focosInternos.rotation.z += .0022;
    focosInternos.rotation.y -= .0034;
    nucleo.rotation.y -= .0056;
    nucleo.rotation.x = Math.sin(seg * .35) * .16;
    nucleo.scale.setScalar(1 + Math.sin(seg * 1.4) * .035 + pulso * .13);
    nucleo.material.opacity = .34 + pulso * .16;
    nucleo.material.size = .017 + pulso * .009;
    gaiola.rotation.y += .0042;
    gaiola.rotation.z -= .0026;
    desenhar(seg);
  }

  const aoMover = e => {
    const r = palco.getBoundingClientRect();
    alvoX = ((e.clientX - r.left) / r.width - .5) * .3;
    alvoY = (.5 - (e.clientY - r.top) / r.height) * .24;
  };
  const aoSair = () => { alvoX = alvoY = 0; };

  const observador = new ResizeObserver(() => { if (medir() && semMovimento) desenhar(6); });
  observador.observe(palco);
  if (semMovimento) {
    // um quadro so, num instante em que o plasma ja tem forma
    if (medir()) desenhar(6);
  } else {
    medir();
    palco.addEventListener('pointermove', aoMover);
    palco.addEventListener('pointerleave', aoSair);
    quadro = requestAnimationFrame(animar);
  }

  return {
    // nunca abaixa: um toque de tecla no meio do pulso do Entrar nao o interrompe
    pulsar(forca = 1) { pulso = Math.max(pulso, forca); },
    parar() {
      cancelAnimationFrame(quadro);
      observador.disconnect();
      palco.removeEventListener('pointermove', aoMover);
      palco.removeEventListener('pointerleave', aoSair);
      cena.traverse(o => { if (o.geometry) o.geometry.dispose(); if (o.material) o.material.dispose(); });
      texturaLuz.dispose();
      renderizador.dispose();
      renderizador.forceContextLoss();
    },
  };
}
