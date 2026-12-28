// The address comes from the app; leaving this page is still checked by the navigation rules.
document.getElementById("retry").href = decodeURIComponent(location.hash.slice(1));
