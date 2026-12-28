chrome.runtime.onMessage.addListener((message, _sender, sendResponse) => {
  if (!message || message.type !== "READ_PS_SCHEDULE") return false;
  const hasScheduleDom = Boolean(
    document.getElementById("SSR_SSENRL_LIST") ||
    document.querySelector('[id^="CLASS_MTG_VW$scroll$"]') ||
    document.querySelector('[id^="win0divDERIVED_REGFRM1_DESCR20$"]') ||
    document.getElementById("WEEKLY_SCHED_HTMLAREA") ||
    document.querySelector('[id^="SSR_DUMMY_RECV1"]')
  );
  if (!hasScheduleDom) return false;
  sendResponse({
    ok: true,
    url: location.href,
    html: document.documentElement.outerHTML
  });
  return false;
});
