// Clear badge when popup opens
chrome.runtime.onMessage.addListener((msg) => {
  if (msg.type === 'POPUP_OPENED') {
    chrome.action.setBadgeText({ text: '' })
  }
})
