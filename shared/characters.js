// ゲームA・ゲームBで共通の6キャラクター。
// ※ 名前・能力はすべて仮。正式な内容が決まったらここを書き換える。
// ability はルール側が参照するキー。ゲームごとに効果の実装を持つ。
export const CHARACTERS = [
  { id: 'knight', name: '騎士', icon: '🛡️', color: '#3f7fd1',
    ability: 'knight', desc: '1回だけ、怪物戦で負けたときの失点が1になる' },
  { id: 'scout', name: '斥候', icon: '🏹', color: '#2f9a6e',
    ability: 'scout', desc: '罠にかからない' },
  { id: 'witch', name: '魔女', icon: '🔮', color: '#8a4fc4',
    ability: 'witch', desc: '開始時に「杭の罠」を1つ持っている' },
  { id: 'priest', name: '神官', icon: '✝️', color: '#d9b25f',
    ability: 'priest', desc: '開始時に「癒しの霊薬」を1つ持っている' },
  { id: 'thief', name: '盗賊', icon: '🗝️', color: '#c9772b',
    ability: 'thief', desc: '対人戦があいこでも、相手のアイテムを1つ盗む' },
  { id: 'seer', name: '占い師', icon: '👁️', color: '#b8364e',
    ability: 'seer', desc: '怪物とのじゃんけんの前に、怪物が「出さない手」が1つ分かる' },
];

export function getChar(id) {
  return CHARACTERS.find(c => c.id === id) || null;
}
