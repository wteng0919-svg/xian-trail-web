/**
 * 西安旅游 POI 的 10 类细分字典。
 *
 * category 写在 GeoJSON 的 properties.category 里。
 * 颜色只在这里维护一次：侧栏、图例、地图圆点、弹窗都会读取它。
 */
export const CATEGORIES = [
  {
    id: 'history',
    name: '历史古迹',
    color: '#a63a2e',
    group: 'history',
    description: '城墙、宫殿、陵墓、遗址、故居'
  },
  {
    id: 'religion',
    name: '宗教寺观',
    color: '#b9833f',
    group: 'history',
    description: '佛寺、道观、教堂、清真寺'
  },
  {
    id: 'museum',
    name: '文博场馆',
    color: '#6c5b8e',
    group: 'art',
    description: '博物馆、美术馆、科技馆'
  },
  {
    id: 'culture',
    name: '艺文空间',
    color: '#8b5e78',
    group: 'art',
    description: '剧院、音乐厅、艺术区、书店'
  },
  {
    id: 'park',
    name: '公园绿地',
    color: '#5c7f53',
    group: 'park',
    description: '城市公园、广场、植物园'
  },
  {
    id: 'nature',
    name: '自然山水',
    color: '#35685c',
    group: 'park',
    description: '山、峪、森林、湿地、湖'
  },
  {
    id: 'street',
    name: '商业街区',
    color: '#b26a4a',
    group: 'shopping',
    description: '步行街、美食街、文创街区'
  },
  {
    id: 'mall',
    name: '购物中心',
    color: '#a8425b',
    group: 'shopping',
    description: '购物中心、百货、奥莱'
  },
  {
    id: 'fun',
    name: '主题乐园',
    color: '#c98a32',
    group: 'park',
    description: '海洋馆、动物园、游乐园'
  },
  {
    id: 'transport',
    name: '交通枢纽',
    color: '#4d6b78',
    group: 'transport',
    description: '机场、火车站、客运站'
  }
]

export const CATEGORY_BY_ID = Object.fromEntries(
  CATEGORIES.map((category) => [category.id, category])
)

export const CATEGORY_COLORS = Object.fromEntries(
  CATEGORIES.map((category) => [category.id, category.color])
)

export function categoryName(id) {
  return CATEGORY_BY_ID[id]?.name ?? '未分类'
}

export function categoryColor(id) {
  return CATEGORY_BY_ID[id]?.color ?? '#7a7164'
}
