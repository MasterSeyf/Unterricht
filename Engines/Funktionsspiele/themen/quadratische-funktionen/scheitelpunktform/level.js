// Blockkoordinaten bezeichnen jeweils die untere linke Ecke.
const LEVELS={
  1:{
    title:'Der erste Sprung',task:'Folge den sechs Sternen und überspringe die Pflanze.',
    tip:'Die Sterne liegen symmetrisch. Suche die Mitte zwischen dem ersten und dem letzten Stern.',
    targets:[{a:-1,d:5,e:5,xs:[3,3.8,4.6,5.4,6.2,7]}],
    pipes:[{x:5.95,w:.60,height:1.8}],blocks:[[9,2],[10,2]]
  },
  2:{
    title:'Zwei Flugbahnen',task:'Plane zwei Sprünge. Bleibe beim ersten unter den oberen Blöcken und erreiche danach die hohe Sternenreihe.',
    tip:'Verwende für jede Sternengruppe eine eigene Parabel.',
    targets:[{a:-1,d:3.5,e:2,xs:[2.45,2.75,3,3.25]},
             {a:-.25,d:10,e:5,xs:[6,6.5,7,7.5,8,8.5,9,9.5,10,10.5,11,11.5]}],
    pipes:[{x:9.5,w:.72,height:4.12}],blocks:[[3,3],[3,0],[4,3],[5,3]]
  },
  3:{
    title:'Durch die Engstelle',task:'Überwinde beide Pflanzen. Sammle den Stern über der Blocktreppe ein.',
    tip:'Lande nach der ersten Pflanze rechtzeitig, damit die Figur unter dem senkrechten Hindernis durchlaufen kann.',
    targets:[],extraStars:[[10.5,3.25]],
    pipes:[{x:2.5,w:.72,height:2},{x:8,w:.72,height:4}],
    blocks:[[0,5],[0,6],[1,6],[2,6],[3,6],[4,6],[4,3],[5,3],[5,2],[5,1],
            [9,6],[10,6],[10,5],[11,6],[9,1],[9,0],[10,2],[10,1],[10,0],[11,0]]
  }
};
const ADAPTIVE_HINTS={
  1:['Die Symmetrieachse ist x = 5. Der Scheitel liegt etwas über den beiden höchsten Sternen.','Probiere S(5 | 5). Welche Öffnung ergibt sich mit dem Stern (3 | 1)?'],
  2:['Die erste Parabel hat ihren höchsten Punkt bei (3,5 | 2).','Die zweite ist breiter. Nutze S(10 | 5) und den Stern (6 | 1), um a zu bestimmen.'],
  3:['Der zweite Sprung darf erst beginnen, wenn die Figur vollständig unter den Blöcken hindurch ist.','Probiere für den zweiten Scheitel S(8,4 | 5,125). Wähle eine etwas schmalere Parabel als die Normalparabel.']
};
const LEVEL_QUIZZES={
  1:{question:'Was bewirkt die 5 in der Klammer von −(x−5)²+5?',choices:['Verschiebung nach links','Verschiebung nach rechts','Spiegelung an der x-Achse'],correct:1,explanation:'Bei x = 5 wird der Klammerausdruck null. Dort liegt der Scheitelpunkt.',hint:'Für welchen x-Wert ist x − 5 gleich null?'},
  2:{question:'Welche Parabel ist bei gleichem Scheitelpunkt am breitesten?',choices:['a = −0,25','a = −1','a = −2'],correct:0,explanation:'Je kleiner der Betrag von a ist, desto breiter ist die Parabel.',hint:'Vergleiche die Beträge der drei Streckfaktoren.'},
  3:{question:'Wie erhöhst du den Scheitelpunkt um eine Einheit, ohne die Form zu ändern?',choices:['d um 1 erhöhen','a verdoppeln','e um 1 erhöhen'],correct:2,explanation:'e ist die y-Koordinate des Scheitelpunkts.',hint:'Der Scheitelpunkt hat die Koordinaten S(d | e).'}
};
