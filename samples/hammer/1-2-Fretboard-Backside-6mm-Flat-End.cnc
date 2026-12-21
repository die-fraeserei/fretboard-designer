%
(1-2-Fretboard-Backside-6mm-Flat-End)
(T1 D=6 CR=0 - ZMIN=0 - flat end mill)
N10 G90 G94
N15 G17
N20 G21
(-Attention- Property Safe Retracts is set to Clearance Height.)
(Ensure the clearance height will clear the part and or fixtures.)
(Raise the Z-axis to a safe height before starting the program.)

(Index Pins)
N25 T1 M6
N30 S24000 M3
N35 G17 G90 G94
N40 G54
N45 G0 X59.055 Y137.992
N50 G43 Z22.223
N55 G0 Z12.223
N60 G98 G81 X59.055 Y137.992 Z3.723 R12.223 F1500
N65 X90.773
N70 X87.914 Y480.86
N75 X61.914
N80 G80
N85 G0 Z22.223
(When using Fusion for Personal Use, the feedrate of rapid)
(moves is reduced to match the feedrate of cutting moves,)
(which can increase machining time. Unrestricted rapid moves)
(are available with a Fusion Subscription.)

(Rough Contour)
N90 G0 X39.576 Y179.361
N95 G1 Z22.223 F1500
N100 Z12.223
N105 Z9.723
N110 X37.552 Y33 Z9.314 F1500.3
N115 X112.447 Z9.105
N120 X105.97 Y501.51 Z7.796
N125 X44.029 Z7.623
N130 X37.552 Y33 Z6.314
N135 X112.447 Z6.105
N140 X105.97 Y501.51 Z4.796
N145 X44.029 Z4.623
N150 X37.552 Y33 Z3.314
N155 X112.447 Z3.105
N160 X105.97 Y501.51 Z1.796
N165 X44.029 Z1.623
N170 X37.552 Y33 Z0.314
N175 X112.447 Z0.105
N180 X111.93 Y70.444 Z0
N185 X105.97 Y501.51 F1500
N190 X44.029
N195 X37.552 Y33
N200 X112.447
N205 X111.93 Y70.444
N210 Z22.223
N215 M5
N220 M30
%
