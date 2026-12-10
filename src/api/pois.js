import client from './client'

export function fetchPois(params = {}) {
  return client.get('/pois', { params })
}

export function fetchPoiDetail(poiId) {
  return client.get(`/pois/${poiId}`)
}

export function fetchPoiBySourceId(sourceId) {
  return client.get(`/pois/source/${sourceId}`)
}

export function fetchCategoryCounts() {
  return client.get('/meta/categories')
}

export function fetchDistrictCounts() {
  return client.get('/meta/districts')
}

/**
 * 生成行程。
 * 路径是 /itinerary（不是 /itinerary/generate），以后端 /docs 为准。
 */
export function generateItinerary(payload) {
  return client.post('/itinerary', payload)
}

/**
 * 行程分享：把整份 JSON 存到后端，换一个短 code。
 * 后端没打补丁时这里会 404，调用方要能优雅降级。
 */
export function createTrip(payload) {
  return client.post('/trips', { payload })
}

export function getTrip(code) {
  return client.get(`/trips/${code}`)
}

/**
 * 按现有 poi 重新排顺序 / 重算时间。
 * 只传 id，不传完整对象：让后端用库里的最新数据重排，也避免前端篡改坐标。
 */
export function replanItinerary(payload) {
  return client.post('/itinerary/replan', payload)
}