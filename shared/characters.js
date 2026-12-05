// ゲームA・ゲームBで共通の6キャラクター。
// name は誰でも見える仮の名前。本当の名前と顔写真は暗号化して faces.enc に入れ、
// 仲間用URL（#k=鍵）で開いたときだけ表示する（photos/names.json と tools/build_faces.py）。
// ability はルール側が参照するキー。能力は仮。正式に決まったらここを書き換える。
export const CHARACTERS = [
  { id: 'c1', name: '霧の騎士', icon: '🛡️', color: '#3f7fd1',
    ability: 'knight', desc: '1回だけ、怪物戦で負けたときの失点が1になる' },
  { id: 'c2', name: '灰の斥候', icon: '🏹', color: '#2f9a6e',
    ability: 'scout', desc: '罠にかからない' },
  { id: 'c3', name: '月の魔術師', icon: '🔮', color: '#8a4fc4',
    ability: 'witch', desc: '開始時に「杭の罠」を1つ持っている' },
  { id: 'c4', name: '白の神官', icon: '✝️', color: '#d9b25f',
    ability: 'priest', desc: '開始時に「癒しの霊薬」を1つ持っている' },
  { id: 'c5', name: '影の盗賊', icon: '🗝️', color: '#c9772b',
    ability: 'thief', desc: '対人戦があいこでも、相手のアイテムを1つ盗む' },
  { id: 'c6', name: '星の占い師', icon: '👁️', color: '#b8364e',
    ability: 'seer', desc: '怪物とのじゃんけんの前に、怪物が「出さない手」が1つ分かる' },
];

export function getChar(id) {
  return CHARACTERS.find(c => c.id === id) || null;
}
