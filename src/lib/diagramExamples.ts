/* Example animations. Each one is also attached to the matching base drill ("drill" = its name in
   BASE_DRILLS), so a team that adds the base drills gets them animated.
   Half court: x 0–15 across, y 0–14 from our baseline (rim at 7.5, 1.6).
   Full court: y 0–28 (our rim near y 1.6, the other near y 26.4). */

import { build, withBranches, type DrillDiagram } from "./diagram";
import { L } from "./i18n";

// handy half-court spots
const TOP: [number, number] = [7.5, 8.7];
const LW: [number, number] = [2.3, 6.5], RW: [number, number] = [12.7, 6.5];
const LC: [number, number] = [0.9, 1.3], RC: [number, number] = [14.1, 1.3];

export interface DiagramExample { key: string; name: string; drill?: string; diagram: DrillDiagram }

export const DIAGRAM_EXAMPLES: DiagramExample[] = [
  {
    key: "shoot5", name: L("Lançamento em 5 posições"), drill: "Lançamento em 5 posições",
    diagram: build("half", [
      { o1: LC, o2: [7.5, 3.4], k1: [0.6, 2.2], k2: [1.7, 7.2], k3: [7.5, 9.6], k4: [13.3, 7.2], k5: [14.4, 2.2], _ball: "o2", _note: L("Atirador no canto, passador debaixo do cesto. 5 lançamentos por posição.") },
      { _ball: "o1", _ms: 800, _note: L("Passe ao atirador.") },
      { _shot: true, _ms: 1000, _note: L("Lança e conta os convertidos.") },
      { o1: [2.4, 6.3, "~", 0.6, 4.6], _ball: "o2", _note: L("O passador apanha o ressalto; o atirador muda para os 45º.") },
      { _ball: "o1", _ms: 800 },
      { _shot: true, _ms: 1000 },
      { o1: [7.5, 8.8, "~", 4.4, 9.4], _ball: "o2", _note: L("Frente… e assim até ao outro canto. Depois trocam.") },
      { _ball: "o1", _ms: 800 },
      { _shot: true, _ms: 1000 },
    ]),
  },
  {
    key: "mikan", name: L("Mikan e finalizações"), drill: "Mikan e finalizações",
    diagram: build("half", [
      { o1: [6.2, 1.9], _ball: "o1", _note: L("Debaixo do cesto, bola nas mãos.") },
      { _shot: true, _ms: 700, _note: L("Gancho com a mão direita.") },
      { o1: [8.8, 1.9, "~", 7.5, 2.9], _ball: "o1", _ms: 700, _note: L("Apanha a bola sem a deixar cair e passa para o outro lado.") },
      { _shot: true, _ms: 700, _note: L("Gancho com a mão esquerda.") },
      { o1: [6.2, 1.9, "~", 7.5, 2.9], _ball: "o1", _ms: 700 },
      { _shot: true, _ms: 700, _note: L("30 segundos por variante: Mikan, reverse, mão fraca.") },
    ]),
  },
  {
    key: "3x2", name: L("3x2 / 2x1 contínuo"), drill: "3x2 / 2x1 contínuo",
    diagram: build("full", [
      { o1: [7.5, 16], o2: [2.5, 17.5], o3: [12.5, 17.5], x1: [7.5, 8], x2: [7.5, 3.8], _ball: "o1", _note: L("3 atacam contra 2 defensores em tandem.") },
      { o1: [7.5, 10.5], o2: [2, 7.5], o3: [13, 7.5], x1: [7.5, 9.2], x2: [7.5, 4], _ball: "o1", _ms: 1500, _note: L("Bola pelo meio, extremos abertos e largos.") },
      { o1: [7.5, 9.6], o2: [2.6, 4.8], x2: [4.3, 4.2], x1: [6.4, 6.2], _ball: "o2", _note: L("O defensor de cima obriga ao passe; o de baixo sai à bola.") },
      { o3: [11.2, 3.0, "~", 12.6, 5.4], x1: [9.4, 4.0], _ball: "o3", _note: L("Passe cruzado para o lado fraco.") },
      { _shot: true, _ms: 1000 },
      { x2: [6.4, 3.0], _ball: "x2", _note: L("Quem defendeu ganha a bola e sai em 2x1 para o outro lado.") },
      { x1: [3.8, 18], x2: [9, 16.5], o1: [7.5, 22], _ball: "x2", _ms: 1700, _note: L("O 1 recua e defende sozinho.") },
      { x1: [4.2, 23.2], x2: [9.6, 21.5], o1: [6.2, 22.8], _ball: "x1" },
      { _shot: true, _ms: 1000 },
    ]),
  },
  {
    key: "boxout", name: L("Box-out 1x1 e 3x3"), drill: "Box-out 1x1 e 3x3",
    diagram: build("half", [
      { c: TOP, o1: [11.6, 6.2], x1: [10.6, 4.8], o2: [3.4, 6.2], x2: [4.4, 4.8], _ball: "c", _note: L("O treinador lança; cada defensor está entre o atacante e o cesto.") },
      { _shot: true, x1: [11.0, 5.3], x2: [4.0, 5.3], _screen: ["x1", "x2"], _ms: 1100, _note: L("Vira-se para o atacante e faz contacto (box-out).") },
      { o1: [10.6, 4.4, "~", 12.2, 5.0], o2: [4.4, 4.4, "~", 2.8, 5.0], x1: [10.9, 4.8], x2: [4.1, 4.8], _ms: 900, _note: L("Segura o contacto 2 segundos…") },
      { x1: [8.7, 2.7], o1: [10.2, 3.8], _ball: "x1", _note: L("…e só depois vai à bola. Ponto para quem ganhar o ressalto.") },
    ]),
  },
  {
    key: "star", name: L("Passe em estrela"), drill: "Passe em estrela",
    diagram: build("half", [
      { o1: [7.5, 2.5], o2: [11.8, 5.6], o3: [10.2, 10.6], o4: [4.9, 10.6], o5: [3.2, 5.6], _ball: "o1", _note: L("5 filas em estrela. Passa a saltar uma fila e segue o passe.") },
      { o1: [10.6, 11.3], _ball: "o3", _note: L("Passe e segue para a fila de quem recebeu.") },
      { o3: [2.5, 5.4], _ball: "o5" },
      { o5: [12.5, 5.4], _ball: "o2", _note: L("Varia o passe (peito, picado, por cima) e a mão.") },
      { o2: [4.6, 11.3], _ball: "o4" },
    ]),
  },
  {
    key: "pnr", name: L("Pick & roll 2x2 — leituras"), drill: "Pick & roll 2x2 — leituras",
    diagram: build("half", [
      { o1: TOP, x1: [7.5, 7.6], o5: [10.4, 6.6], x5: [9.9, 5.4], _ball: "o1", _note: L("Portador no topo, o 5 vem bloquear.") },
      { o5: [8.5, 7.4], _screen: ["o5"], _note: L("Bloqueio no defensor da bola.") },
      { o1: [10.7, 6.3, "~", 9.8, 8.8], x1: [8.6, 8.3], x5: [10.0, 6.4], _note: L("Ataca o bloqueio a driblar, ombro com ombro.") },
      { o5: [8.3, 3.0, "~", 7.4, 5.8], x5: [9.8, 4.6], _ball: "o5", _note: L("Se o grande sai à bola: passe ao rolante.") },
      { _shot: true, _ms: 900 },
    ]),
  },
  {
    key: "pnrD", name: L("Defesa do pick & roll"), drill: "Defesa do pick & roll",
    diagram: build("half", [
      { o1: TOP, x1: [7.5, 7.6], o5: [10.4, 6.6], x5: [9.9, 5.4], _ball: "o1", _note: L("Regra da equipa: hedge (sair à bola) e recuperar.") },
      { o5: [8.5, 7.4], _screen: ["o5"] },
      { o1: [10.4, 7.4, "~", 9.6, 8.9], x5: [10.6, 6.6], x1: [9.2, 8.4, "~", 8.4, 9.2], _note: L("Hedge: o grande sai e trava o portador; o defensor passa por cima do bloqueio.") },
      { o5: [8.8, 3.6, "~", 7.6, 5.8], x5: [8.9, 4.4, "~", 9.6, 5.8], x1: [10.6, 7.6], _note: L("O grande recupera ao rolante; o defensor da bola volta ao portador.") },
    ]),
  },
  {
    key: "shell", name: L("Shell drill 4x4"), drill: "Shell drill 4x4",
    diagram: build("half", [
      { o1: [5, 8.8], o2: [10, 8.8], o3: [1.6, 4.4], o4: [13.4, 4.4], x1: [5.3, 7.7], x2: [8.6, 7.0], x3: [2.6, 4.9], x4: [9.4, 3.8], _ball: "o1",
        _note: L("Na bola, a um passe (nega) e a dois passes (ajuda no garrafão).") },
      { x2: [9.7, 7.7], x1: [6.6, 6.9], x4: [12.4, 5.0], x3: [5.8, 3.8], _ball: "o2", _note: L("A bola mexe e os 4 mexem ao mesmo tempo, no tempo do passe.") },
      { x4: [12.8, 4.9], x2: [10.6, 6.6], x1: [7.7, 6.3], x3: [7.3, 3.2], _ball: "o4" },
      { o4: [12.9, 1.8, "~", 14.0, 3.2], x4: [13.5, 2.6], x3: [10.0, 2.2], x1: [7.6, 4.0], _note: L("Penetração pela linha de fundo: a ajuda pára a bola e os outros rodam.") },
    ]),
  },
  {
    key: "zone", name: L("Ataque à zona 2-3"), drill: "Ataque à zona 2-3",
    diagram: build("half", [
      { o1: [6.2, 8.8], o2: RW, o3: LW, o4: RC, o5: [7.5, 6.0], x1: [5.6, 6.6], x2: [9.4, 6.6], x3: [4.1, 3.0], x4: [7.5, 2.6], x5: [10.9, 3.0], _ball: "o1",
        _note: L("Zona 2-3. Um jogador no poste alto, no buraco da zona.") },
      { x1: [6.5, 6.4], x2: [8.5, 6.4], x4: [7.5, 4.3], _ball: "o5", _note: L("Bola no poste alto: a zona fecha no meio…") },
      { x5: [13.0, 2.0], x4: [9.0, 2.8], _ball: "o4", _note: L("…e o canto fica aberto.") },
      { _shot: true, _ms: 1000, _note: L("Lançamento do canto antes de a zona chegar.") },
    ]),
  },
  {
    key: "giveGo", name: L("Passa e corta"), drill: "Passa e corta a 2 toques",
    diagram: build("half", [
      { o1: TOP, x1: [7.5, 7.6], o2: RW, x2: [11.9, 5.8], _ball: "o1", _note: L("Máximo 2 dribles por posse: passa e mexe-te.") },
      { x1: [8.6, 6.9], _ball: "o2", _note: L("Passe à ala; o defensor salta para a bola.") },
      { o1: [8.1, 2.6, "~", 9.6, 6.8], x1: [8.9, 4.9], _note: L("Passa e corta: ganha a frente ao defensor.") },
      { _ball: "o1", _ms: 800 },
      { _shot: true, _ms: 800 },
    ]),
  },
  {
    key: "transD", name: L("Regresso defensivo ao sprint"), drill: "Regresso defensivo ao sprint",
    diagram: build("full", [
      { o1: [7.5, 20], o2: [2, 23], o3: [13, 23], o4: [5.6, 25.4], o5: [9.4, 25.4], x1: [7, 23.6], x2: [3.2, 24.6], x3: [11.8, 24.6], _ball: "o1",
        _note: L("Atacamos o cesto do fundo.") },
      { _shot: true, _ms: 1000, _note: L("Lançamento: os 3 de fora recuam logo.") },
      { x2: [6.2, 26], o1: [7.5, 11], o2: [4, 10.5], o3: [11, 10.5], o4: [6.6, 26.2], o5: [8.6, 26.2], _ball: "x2", _ms: 1600,
        _note: L("3 atrás da linha da bola em 3 segundos; 2 vão ao ressalto.") },
      { x1: [4.5, 17], x3: [11, 16], _ball: "x1", _note: L("O adversário sai, mas já temos 3 em defesa.") },
    ]),
  },
  {
    key: "press", name: L("Ataque contra pressão"), drill: "Ataque contra pressão (4x4 + 1)",
    diagram: build("full", [
      { o1: [8.6, 0.3], o2: [4, 4.5], x2: [4.6, 5.8], o3: [11, 4.5], x3: [10.4, 5.8], o4: [7.5, 13], x4: [7.5, 11.8], _ball: "o1",
        _note: L("Reposição contra pressão a campo inteiro.") },
      { o2: [3, 2.2, "~", 5.4, 3.0], x2: [3.8, 3.4], _ball: "o2", _note: L("Corte em V para receber; nunca driblar para o canto.") },
      { o4: [7.5, 8.8], x4: [7.8, 10.2], o1: [6.4, 3.6], x3: [5.0, 4.4], _ball: "o4", _note: L("Quando chega a dobra: passe por cima da pressão ao meio.") },
      { o3: [12.2, 16, "~", 13.2, 9.5], _ball: "o3", _ms: 1500, _note: L("Sai em velocidade pelo corredor.") },
    ]),
  },
  {
    key: "ftFatigue", name: L("Lances livres com fadiga"), drill: "Lances livres com fadiga",
    diagram: build("full", [
      { o1: [7.5, 27.4], c: [11.5, 4.5], _ball: "c", _note: L("Parte da linha de fundo do outro lado.") },
      { o1: [7.5, 5.8], _ms: 2400, _note: L("Sprint de campo inteiro até à linha de lance livre.") },
      { _ball: "o1", _ms: 700 },
      { _shot: true, _ms: 1000, _note: L("2 lances livres. Objetivo por série (ex.: 7/10).") },
    ]),
  },
  {
    key: "agility", name: L("Circuito de agilidade e deslocamentos"), drill: "Circuito de agilidade e deslocamentos",
    diagram: build("half", [
      { o1: [3, 13.3], k1: [3, 12], k2: [6.2, 10], k3: [3, 8], k4: [6.2, 6], k5: [3, 4], k6: [9, 4], k7: [12.4, 4],
        _note: L("Zigue-zague entre cones, depois deslocamentos defensivos laterais.") },
      { o1: [6.6, 10], _ms: 800, _note: L("Sprint curto e mudança de direção em cada cone.") },
      { o1: [2.6, 8], _ms: 800 },
      { o1: [6.6, 6], _ms: 800 },
      { o1: [2.6, 4], _ms: 800 },
      { o1: [9, 3.6], _ms: 1300, _note: L("Deslocamento defensivo: baixo, sem cruzar os pés.") },
      { o1: [12.4, 3.6], _ms: 1100 },
      { o1: [9, 3.6], _ms: 1100 },
    ]),
  },
  {
    key: "ttest", name: L("T-test de agilidade"),
    diagram: build("half", [
      { o1: [7.5, 12.6], k1: [7.5, 12.2], k2: [7.5, 3.1], k3: [2.9, 3.1], k4: [12.1, 3.1], _note: L("T-test: cones em T (9,14 m em frente, 4,57 m para cada lado).") },
      { o1: [7.5, 3.4], _ms: 1300, _note: L("Sprint em frente até ao cone do meio.") },
      { o1: [3.2, 3.4], _ms: 1100, _note: L("Deslocamento lateral para a esquerda, toca no cone.") },
      { o1: [11.8, 3.4], _ms: 1700, _note: L("Lateral para a direita até ao outro cone.") },
      { o1: [7.5, 3.4], _ms: 1100, _note: L("Volta ao meio.") },
      { o1: [7.5, 12.6], _ms: 1500, _note: L("Corrida de costas até à partida. Cronometrar.") },
    ]),
  },
  {
    key: "offscreen", name: L("Bloqueio indireto: Curl ou Blast"),
    diagram: withBranches(
      build("half", [
        { o1: [7.5, 8.8], o2: [3.0, 1.8], o3: [4.8, 5.6], x1: [7.5, 7.6], x2: [3.8, 2.5], x3: [5.4, 4.9], _ball: "o1",
          _note: L("O3 vai fazer um bloqueio indireto (para baixo) a O2.") },
        { o3: [3.5, 3.4], x3: [4.3, 3.9], _screen: ["o3"], _note: L("Bloqueio indireto de O3 para O2.") },
        { o2: [2.7, 3.9, "~", 2.2, 2.9], x2: [2.5, 3.1], _note: L("O2 sai do bloqueio e lê o defensor: é aqui que escolhe.") },
        { o2: [6.2, 2.6, "~", 4.6, 5.0], x2: [4.6, 3.6], o3: [3.6, 5.6], _note: L("Curl Cut: o defensor segue por trás — O2 contorna o bloqueador e corta para o cesto.") },
        { _ball: "o2", _note: L("Passe de O1 para O2 a caminho do cesto.") },
        { _shot: true, _ms: 1000, _note: L("Finalização perto do aro.") },
      ]),
      L("Curl Cut"),
      [{
        name: L("Blast Cut"), from: 2,
        steps: build("half", [
          { o2: [2.4, 7.2, "~", 1.9, 5.3], x2: [3.2, 4.6], o3: [5.6, 2.4], x3: [4.6, 3.2],
            _opts: [["o1", "o2"], ["o1", "o3"]],
            _note: L("Blast Cut: o defensor passa por baixo — O2 sai disparado para o perímetro. O1 tem duas opções de passe: 1 O2 aberto, 2 O3 a rolar.") },
          { _ball: "o2", _note: L("Passe para O2 fora.") },
          { _shot: true, _ms: 1000, _note: L("Lançamento de O2 em posição exterior.") },
        ]),
      }],
    ),
  },
  {
    key: "twoballs", name: L("Lançamento a 2 bolas com passadores"),
    diagram: build("half", [
      { o1: [2.4, 6.4], o2: [12.6, 6.4], o3: [5.6, 2.8], o4: [9.4, 2.8], _balls: ["o3", "o4"],
        _note: L("Dois atiradores e dois passadores, cada passador com uma bola.") },
      { _balls: ["o1", "o2"], _ms: 900, _note: L("Os dois passes saem ao mesmo tempo.") },
      { _shots: ["o1", "o2"], _balls: [], _ms: 1000, _note: L("Lançam os dois.") },
      { o1: [4.4, 8.4, "~", 2.6, 8.6], o2: [10.6, 8.4, "~", 12.4, 8.6], o3: [6.6, 2.2], o4: [8.4, 2.2], _balls: ["o3", "o4"], _note: L("Os passadores apanham o ressalto e os atiradores mudam de posição.") },
      { _balls: ["o1", "o2"], _ms: 900 },
      { _shots: ["o1", "o2"], _balls: [], _ms: 1000, _note: L("Ao fim de 10 lançamentos trocam passadores e atiradores.") },
    ]),
  },
];

/** Example animation for a base drill, by its (Portuguese) name. */
export const exampleForDrill = (name: string) => DIAGRAM_EXAMPLES.find((x) => x.drill === name)?.diagram;
