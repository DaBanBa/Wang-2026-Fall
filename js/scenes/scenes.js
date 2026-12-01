export default () => {
   return {
      enableSceneReloading: true,
      scenes: [ 
            { name: "HPWand"    , path: "./HPWand.js"    , public: true },
            { name: "PLEASE HOLD", path: "./PLEASEHOLD/game.js", public: true },
            { name: "Overcooked" , path: "./Overcooked/game.js", public: true },
            { name: "ICanSeeYou", path: "./ICanSeeYou/scene.js", public: true },
            { name: "inception" , path: "./inception/inception.js", public: true },
            { name: "SO101Interaction", path: "./SO101Interaction/SO101.js", public: true },
            { name: "Rocket League", path: "./MarioCart/MarioCart.js", public: true },
            { name: "Experiement", path: "./Experiement.js", public: true },
            { name: "DnD", path: "./DnD/game.js", public: true },
            { name: "myWorkspace" , path: "./myWorkspace/myWorkspace.js" , public: true },
            { name: "myRoom", path: "./myRoom/room.js", public: true },
      ]
   };
}
