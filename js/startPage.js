// Get started (start.html) has two sets of screens: the soccer request (js/startSoccer.js, no account needed)
// and the taps for running, strength, fitness and personal invite links (js/start.js).
import { opensSoccerRequest } from "./soccerRequest.js";

import(opensSoccerRequest(location.search) ? "./startSoccer.js" : "./start.js");
