const v = $('v');
v.onerror = () => { $('error').hidden = false; };
// A recording without a stored length (the browser could not add it) gets one by jumping to its end.
v.onloadedmetadata = () => {
  if (v.duration === Infinity) { v.ontimeupdate = () => { v.ontimeupdate = null; v.currentTime = 0; }; v.currentTime = 1e9; }
};
