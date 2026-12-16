/*
 * The synthetic fed-batch example for the Digital twin page: five runs generated
 * by the engine's own fed-batch model with added noise (kalos-engine
 * examples/digital_twin_bioprocess.py, `past_runs`, numpy seed 1000, feed 400 g/L).
 * The `vessel` column is added here: the engine example simulates 2 L runs and names
 * no vessel, so "bench bioreactor" is this page's statement about a simulation.
 * Simulated, not lab data: the page loads it as `synthetic_reference` and badges
 * it "Example data". Kept as a module, not a file in public/, so it needs no
 * unauthenticated static route.
 */
export const EXAMPLE_SHEET_NAME = "fed-batch-synthetic.csv";
/** The feed concentration the example was generated with, in g/L. */
export const EXAMPLE_S_FEED = 400;

export const EXAMPLE_SHEET_CSV = `run,time_h,biomass_g_L,substrate_g_L,product_g_L,feed_L_h,volume_L,vessel
past run 1,0,0.1916,14.7717,0.0336,0,2,bench bioreactor
past run 1,2,0.4582,14.6803,0.0263,0,,bench bioreactor
past run 1,4,0.7899,13.8559,0.1372,0,,bench bioreactor
past run 1,6,1.6423,12.7059,0.3231,0,,bench bioreactor
past run 1,8,3.1253,8.9161,0.7549,0,,bench bioreactor
past run 1,10,5.6768,3.6019,1.5482,0.01,,bench bioreactor
past run 1,12,9.3671,0.1764,2.7154,0.01,,bench bioreactor
past run 1,14,11.2958,0.1417,3.0459,0.01,,bench bioreactor
past run 1,16,13.3280,0.1228,3.8954,0.01,,bench bioreactor
past run 1,18,14.7740,0.1135,4.7767,0.01,,bench bioreactor
past run 1,20,16.8972,0.1132,5.4708,0.01,,bench bioreactor
past run 1,22,18.7135,0.0759,6.1395,0.01,,bench bioreactor
past run 1,24,20.6375,0.0381,6.6243,0.01,,bench bioreactor
past run 1,26,22.7326,0.0247,7.3991,0.01,,bench bioreactor
past run 1,28,23.0247,0.0581,8.3580,0.01,,bench bioreactor
past run 1,30,26.1145,0.0813,9.2985,0.01,,bench bioreactor
past run 2,0,0.2851,20.0488,0.0123,0,2,bench bioreactor
past run 2,2,0.5802,19.1498,0.0621,0,,bench bioreactor
past run 2,4,1.2240,17.5546,0.2639,0,,bench bioreactor
past run 2,6,2.2940,17.0560,0.5378,0,,bench bioreactor
past run 2,8,4.6644,11.6965,1.1048,0,,bench bioreactor
past run 2,10,8.6871,2.7182,2.3332,0.02,,bench bioreactor
past run 2,12,13.6618,0.2648,3.7821,0.02,,bench bioreactor
past run 2,14,17.1494,0.2208,4.7879,0.02,,bench bioreactor
past run 2,16,21.7751,0.1624,6.1377,0.02,,bench bioreactor
past run 2,18,23.9168,0.1112,7.5315,0.02,,bench bioreactor
past run 2,20,28.2913,0.0908,8.6711,0.02,,bench bioreactor
past run 2,22,30.1793,0.1116,10.1466,0.02,,bench bioreactor
past run 2,24,32.7403,0.0904,11.6570,0.02,,bench bioreactor
past run 2,26,36.0749,0.0513,11.7578,0.02,,bench bioreactor
past run 2,28,39.1723,0.0089,13.1014,0.02,,bench bioreactor
past run 2,30,39.8344,0.0384,14.5308,0.02,,bench bioreactor
past run 3,0,0.1871,25.9721,0.0000,0,2,bench bioreactor
past run 3,2,0.3695,23.4095,0.0507,0,,bench bioreactor
past run 3,4,0.7467,23.3923,0.2010,0,,bench bioreactor
past run 3,6,1.5505,22.1777,0.3772,0,,bench bioreactor
past run 3,8,3.1447,19.3942,0.8205,0,,bench bioreactor
past run 3,10,6.0589,12.9387,1.6020,0,,bench bioreactor
past run 3,12,11.3377,1.4867,3.2563,0.03,,bench bioreactor
past run 3,14,17.8338,0.3764,4.5287,0.03,,bench bioreactor
past run 3,16,23.7823,0.1981,6.2495,0.03,,bench bioreactor
past run 3,18,27.3309,0.1285,8.0625,0.03,,bench bioreactor
past run 3,20,33.0335,0.1361,9.3952,0.03,,bench bioreactor
past run 3,22,36.2339,0.1345,11.8909,0.03,,bench bioreactor
past run 3,24,41.8802,0.1042,12.5506,0.03,,bench bioreactor
past run 3,26,45.0826,0.0743,14.2255,0.03,,bench bioreactor
past run 3,28,50.2676,0.0698,16.2031,0.03,,bench bioreactor
past run 3,30,54.1365,0.0764,18.7970,0.03,,bench bioreactor
past run 4,0,0.3384,10.0143,0.0130,0,2,bench bioreactor
past run 4,2,0.7894,9.2020,0.0976,0,,bench bioreactor
past run 4,4,1.4656,7.7368,0.3706,0,,bench bioreactor
past run 4,6,2.9574,5.0546,0.7079,0,,bench bioreactor
past run 4,8,5.0463,0.3279,1.3128,0.015,,bench bioreactor
past run 4,10,7.7633,0.5207,2.0159,0.015,,bench bioreactor
past run 4,12,11.1940,0.2389,3.0144,0.015,,bench bioreactor
past run 4,14,13.7934,0.1857,3.6462,0.015,,bench bioreactor
past run 4,16,16.8625,0.1689,4.8007,0.015,,bench bioreactor
past run 4,18,19.6894,0.0840,5.7037,0.015,,bench bioreactor
past run 4,20,20.7458,0.1107,6.7045,0.015,,bench bioreactor
past run 4,22,24.3170,0.0965,7.4958,0.015,,bench bioreactor
past run 4,24,27.1647,0.0990,8.4580,0.015,,bench bioreactor
past run 4,26,29.4827,0.0641,9.7202,0.015,,bench bioreactor
past run 4,28,29.2270,0.0485,10.9053,0.015,,bench bioreactor
past run 4,30,33.9670,0.0420,11.7542,0.015,,bench bioreactor
past run 5,0,0.3208,14.7823,0.0000,0,2,bench bioreactor
past run 5,2,0.5570,14.9523,0.1030,0,,bench bioreactor
past run 5,4,1.1653,12.7583,0.2426,0,,bench bioreactor
past run 5,6,2.3467,11.1984,0.5085,0,,bench bioreactor
past run 5,8,4.3947,6.4568,1.2641,0.025,,bench bioreactor
past run 5,10,8.3055,7.9734,2.2638,0.025,,bench bioreactor
past run 5,12,16.6632,2.0399,4.5120,0.025,,bench bioreactor
past run 5,14,21.4323,0.1713,5.5825,0.025,,bench bioreactor
past run 5,16,25.6788,0.1776,7.0196,0.025,,bench bioreactor
past run 5,18,28.7816,0.1113,8.6733,0.025,,bench bioreactor
past run 5,20,30.7707,0.0504,10.0153,0.025,,bench bioreactor
past run 5,22,35.8874,0.0934,11.7429,0.025,,bench bioreactor
past run 5,24,38.4089,0.0828,12.7622,0.025,,bench bioreactor
past run 5,26,42.5895,0.0471,14.4763,0.025,,bench bioreactor
past run 5,28,47.4721,0.0694,16.1988,0.025,,bench bioreactor
past run 5,30,50.9640,0.0192,17.3776,0.025,,bench bioreactor
`;
